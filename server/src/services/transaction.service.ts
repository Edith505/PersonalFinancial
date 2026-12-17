import { checkSubCategory } from "./category.service.js";
import { getAccountBalances } from "./account-balances.js";
import { prisma } from "../config/database.js";
import type { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../utils/AppError.js";
import type {
  CreateTransactionInput,
  ListTransactionsQuery,
} from "../validators/transaction.validator.js";

const transactionSelect = {
  id: true,
  type: true,
  status: true,
  description: true,
  merchant: true,
  amountMinor: true,
  currencyCode: true,
  transactionDate: true,
  postedAt: true,
  projectId: true,
  transferAsFee: { select: { id: true } },
  scheduledOccurrence: { select: { id: true } },
  account: {
    select: {
      id: true,
      name: true,
      currency: { select: { minorUnit: true } },
    },
  },
  financialProfile: { select: { id: true, name: true } },
  subCategory: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, type: true } },
  paymentCard: {
    select: { id: true, nickname: true, last4: true, isActive: true },
  },
} satisfies Prisma.TransactionSelect;

type SelectedTransaction = Prisma.TransactionGetPayload<{
  select: typeof transactionSelect;
}>;

function serializeTransaction(transaction: SelectedTransaction) {
  return {
    id: transaction.id,
    type: transaction.type,
    status: transaction.status,
    description: transaction.description,
    merchant: transaction.merchant,
    amountMinor: transaction.amountMinor.toString(),
    currencyCode: transaction.currencyCode,
    minorUnit: transaction.account.currency.minorUnit,
    transactionDate: transaction.transactionDate.toISOString(),
    postedAt: transaction.postedAt?.toISOString() ?? null,
    projectId: transaction.projectId,
    linked: Boolean(
      transaction.transferAsFee || transaction.scheduledOccurrence,
    ),
    account: { id: transaction.account.id, name: transaction.account.name },
    financialProfile: transaction.financialProfile,
    category: transaction.category,
    subCategory: transaction.subCategory,
    paymentCard: transaction.paymentCard,
  };
}

export async function cancelTransaction(userId: string, transactionId: string) {
  return prisma.$transaction(async (tx) => {
    const transaction = await tx.transaction.findUnique({
      where: { userId_id: { userId, id: transactionId } },
      select: {
        ...transactionSelect,
        transferAsFee: { select: { id: true } },
        scheduledOccurrence: { select: { id: true } },
      },
    });

    if (!transaction) {
      throw new AppError(
        404,
        "TRANSACTION_NOT_FOUND",
        "La transaction demandée est indisponible.",
      );
    }

    // Une nouvelle tentative après une réponse réseau perdue reste sans effet.
    if (transaction.status === "CANCELLED") {
      return serializeTransaction(transaction);
    }

    if (transaction.transferAsFee || transaction.scheduledOccurrence) {
      throw new AppError(
        409,
        "TRANSACTION_LINKED",
        "Cette transaction dépend d’un virement ou d’une opération récurrente. Son annulation doit être traitée avec l’opération liée.",
      );
    }

    if (transaction.type === "ADJUSTMENT") {
      throw new AppError(
        409,
        "TRANSACTION_NOT_CANCELLABLE",
        "Seuls les revenus et dépenses comptabilisés peuvent être annulés ici.",
      );
    }

    // Le compte peut être inactif : corriger son historique reste possible.
    // La date de comptabilisation initiale est conservée pour la traçabilité.
    const cancelled = await tx.transaction.update({
      where: { userId_id: { userId, id: transactionId } },
      data: { status: "CANCELLED" },
      select: transactionSelect,
    });

    await tx.auditLog.create({
      data: {
        userId,
        action: "CANCEL",
        entityType: "TRANSACTION",
        entityId: transactionId,
      },
    });

    // listAccounts exclut déjà les transactions qui ne sont pas POSTED.
    return serializeTransaction(cancelled);
  });
}

export async function listTransactions(
  userId: string,
  query: ListTransactionsQuery,
) {
  const monthStart = query.month
    ? new Date(`${query.month}-01T00:00:00.000Z`)
    : null;
  const monthEnd = monthStart ? new Date(monthStart) : null;
  if (monthEnd) monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
  const where: Prisma.TransactionWhereInput = {
    userId,
    ...(query.status ? { status: query.status } : {}),
    ...(monthStart && monthEnd
      ? { transactionDate: { gte: monthStart, lt: monthEnd } }
      : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.subCategoryId ? { subCategoryId: query.subCategoryId } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search } },
            { merchant: { contains: query.search } },
            { category: { name: { contains: query.search } } },
            { subCategory: { name: { contains: query.search } } },
          ],
        }
      : {}),
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.paymentCardId ? { paymentCardId: query.paymentCardId } : {}),
    ...(query.financialProfileId
      ? { financialProfileId: query.financialProfileId }
      : {}),
  };

  return prisma.$transaction(async (tx) => {
    const filterCard = query.paymentCardId
      ? await tx.paymentCard.findUnique({
          where: { userId_id: { userId, id: query.paymentCardId } },
          select: { id: true, nickname: true, last4: true, isActive: true },
        })
      : null;
    if (query.paymentCardId && !filterCard) {
      throw new AppError(
        404,
        "CARD_NOT_FOUND",
        "La carte demandée est indisponible.",
      );
    }
    const total = await tx.transaction.count({ where });
    const orderBy: Prisma.TransactionOrderByWithRelationInput[] = [];
    if (query.sort === "highest" || query.sort === "lowest") {
      orderBy.push(
        { currencyCode: "asc" },
        { amountMinor: query.sort === "highest" ? "desc" : "asc" },
      );
    } else if (query.sort === "description") {
      orderBy.push({ description: "asc" });
    }
    const direction = query.sort === "oldest" ? "asc" : "desc";
    orderBy.push({ transactionDate: direction }, { id: direction });
    const items = await tx.transaction.findMany({
      where,
      orderBy,
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: transactionSelect,
    });

    const balanceId = query.accountId ?? query.balanceAccountId;
    const account = balanceId
      ? await tx.financialAccount.findFirst({
          where: { id: balanceId, userId },
          select: {
            id: true,
            name: true,
            currencyCode: true,
            openingBalanceMinor: true,
            openingBalanceDate: true,
            currency: { select: { minorUnit: true } },
          },
        })
      : null;
    const balances = account
      ? await getAccountBalances(tx, userId, [account], new Date())
      : null;
    return {
      balance:
        account && balances
          ? {
              id: account.id,
              name: account.name,
              currencyCode: account.currencyCode,
              minorUnit: account.currency.minorUnit,
              balanceMinor: balances.get(account.id)!.toString(),
            }
          : null,
      items: items.map(serializeTransaction),
      filterCard,
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        total,
        totalPages: Math.ceil(total / query.pageSize),
      },
    };
  });
}

export async function getTransactionFilterOptions(userId: string) {
  return prisma.$transaction(async (tx) => {
    const accounts = await tx.financialAccount.findMany({
      where: { userId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, currencyCode: true, isActive: true },
    });
    const profiles = await tx.financialProfile.findMany({
      where: { userId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, isActive: true },
    });
    return { accounts, profiles };
  });
}

export async function getTransactionOptions(userId: string) {
  return prisma.$transaction(async (tx) => {
    const profiles = await tx.financialProfile.findMany({
      where: { userId, isActive: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    });
    const accounts = await tx.financialAccount.findMany({
      where: {
        userId,
        isActive: true,
        financialProfile: { isActive: true },
        currency: { isActive: true },
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        type: true,
        financialProfileId: true,
        currencyCode: true,
        openingBalanceDate: true,
        currency: { select: { minorUnit: true } },
        paymentCards: {
          where: { userId, isActive: true },
          orderBy: [{ nickname: "asc" }, { id: "asc" }],
          select: { id: true, nickname: true, last4: true },
        },
      },
    });
    const categories = await tx.category.findMany({
      where: { userId, isActive: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        type: true,
        subCategories: {
          where: { isActive: true },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        },
      },
    });

    const projects = await tx.project.findMany({
      where: { userId, status: "ACTIVE" },
      select: { id: true, name: true, currencyCode: true, financialProfileId: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return {
      projects,
      profiles,
      categories,
      accounts: accounts.map((account) => ({
        id: account.id,
        name: account.name,
        type: account.type,
        financialProfileId: account.financialProfileId,
        currencyCode: account.currencyCode,
        minorUnit: account.currency.minorUnit,
        openingBalanceDate: account.openingBalanceDate.toISOString(),
        paymentCards: account.paymentCards,
      })),
    };
  });
}

export async function createTransaction(
  userId: string,
  input: CreateTransactionInput,
  editId?: string,
) {
  return prisma.$transaction(async (tx) => {
    const account = await tx.financialAccount.findUnique({
      where: { userId_id: { userId, id: input.accountId } },
      select: {
        id: true,
        isActive: true,
        currencyCode: true,
        openingBalanceDate: true,
        financialProfile: { select: { isActive: true } },
        currency: { select: { isActive: true } },
      },
    });
    if (!account) {
      throw new AppError(
        404,
        "ACCOUNT_NOT_FOUND",
        "Le compte demandé est indisponible.",
      );
    }
    if (
      !account.isActive ||
      !account.financialProfile.isActive ||
      !account.currency.isActive
    ) {
      throw new AppError(
        409,
        "ACCOUNT_UNAVAILABLE",
        "Le compte, son profil et sa devise doivent être actifs.",
      );
    }

    if (input.paymentCardId !== undefined) {
      const card = await tx.paymentCard.findFirst({
        where: { userId, id: input.paymentCardId, linkedAccountId: account.id },
        select: { id: true, isActive: true },
      });
      if (!card) {
        throw new AppError(
          404,
          "TRANSACTION_CARD_NOT_FOUND",
          "Cette carte est indisponible pour le compte choisi.",
        );
      }
      if (!card.isActive) {
        throw new AppError(
          409,
          "TRANSACTION_CARD_INACTIVE",
          "La carte choisie est inactive.",
        );
      }
    }

    if (
      input.projectId &&
      (input.type !== "EXPENSE" ||
        !(await tx.project.findFirst({
          where: {
            userId,
            id: input.projectId,
            status: "ACTIVE",
            currencyCode: account.currencyCode,
            OR: [
              { financialProfileId: null },
              { financialProfileId: input.financialProfileId },
            ],
          },
        })))
    ) {
      throw new AppError(
        409,
        "PROJECT_UNAVAILABLE",
        "Projet incompatible avec cette dépense.",
      );
    }
    const profile = await tx.financialProfile.findFirst({
      where: { userId, id: input.financialProfileId, isActive: true },
      select: { id: true },
    });
    if (!profile) {
      throw new AppError(
        404,
        "PROFILE_NOT_FOUND",
        "Le profil demandé est indisponible.",
      );
    }

    const category = await tx.category.findFirst({
      where: { userId, id: input.categoryId, isActive: true },
      select: { id: true, type: true },
    });
    if (!category) {
      throw new AppError(
        404,
        "CATEGORY_NOT_FOUND",
        "La catégorie demandée est indisponible.",
      );
    }
    if (category.type !== input.type) {
      throw new AppError(
        400,
        "CATEGORY_TYPE_MISMATCH",
        "Le type de la catégorie doit correspondre à celui de la transaction.",
      );
    }

    const transactionDate = new Date(input.transactionDate);
    const postedAt = new Date();
    if (
      !Number.isFinite(transactionDate.getTime()) ||
      transactionDate > postedAt
    ) {
      throw new AppError(
        400,
        "INVALID_TRANSACTION_DATE",
        "La date de transaction doit être valide et non future.",
      );
    }
    if (transactionDate < account.openingBalanceDate) {
      throw new AppError(
        400,
        "TRANSACTION_BEFORE_OPENING",
        "La transaction ne peut pas précéder le début du suivi du compte.",
      );
    }

    const existing = editId
      ? await tx.transaction.findUnique({
          where: { userId_id: { userId, id: editId } },
          select: transactionSelect,
        })
      : null;
    if (editId && !existing)
      throw new AppError(
        404,
        "TRANSACTION_NOT_FOUND",
        "Transaction indisponible.",
      );
    if (
      existing &&
      (existing.transferAsFee ||
        existing.scheduledOccurrence ||
        existing.type !== input.type ||
        existing.account.id !== account.id ||
        existing.status === "CANCELLED" ||
        (existing.status === "POSTED" && input.status !== "POSTED"))
    ) {
      throw new AppError(
        409,
        "TRANSACTION_LOCKED",
        "Cette modification est interdite.",
      );
    }
    await checkSubCategory(tx, userId, category.id, input.subCategoryId);
    const data = {
      userId,
      subCategoryId: input.subCategoryId ?? null,
      accountId: account.id,
      paymentCardId: input.paymentCardId ?? null,
      projectId: input.projectId ?? null,
      financialProfileId: profile.id,
      categoryId: category.id,
      type: input.type,
      description: input.description,
      merchant: input.merchant ?? null,
      amountMinor: input.amountMinor,
      currencyCode: account.currencyCode,
      transactionDate,
      status: input.status,
      postedAt:
        input.status === "PENDING" ? null : (existing?.postedAt ?? postedAt),
    };
    const transaction = existing
      ? await tx.transaction.update({
          where: { userId_id: { userId, id: existing.id } },
          data,
          select: transactionSelect,
        })
      : await tx.transaction.create({ data, select: transactionSelect });
    await tx.auditLog.create({
      data: {
        userId,
        entityType: "TRANSACTION",
        entityId: transaction.id,
        action: existing ? "UPDATE" : "CREATE",
      },
    });

    // Le solde est calculé depuis le journal par listAccounts.
    // Ne pas modifier openingBalanceMinor ici : le mouvement serait compté deux fois.
    return serializeTransaction(transaction);
  });
}
