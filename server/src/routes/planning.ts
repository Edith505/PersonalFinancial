import { advance } from "../services/calendar.js";
import { checkSubCategory } from "../services/category.service.js";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { getAccountBalances } from "../services/account-balances.js";
import { parse, check } from "./management.js";
import type { Prisma, AuditEntityType } from "../generated/prisma/client.js";

export const planning = Router();
const id = z.string().min(1).max(100),
  name = z.string().trim().min(1).max(100);
const money = z
  .string()
  .regex(/^[1-9]\d{0,11}$/)
  .transform(BigInt);
const date = z.iso.date().regex(/^20/);
const info = {
  name,
  description: z.string().trim().max(1000).optional(),
  financialProfileId: id.optional(),
  currencyCode: z.string().length(3),
};
const goalType = z.enum([
  "EMERGENCY_FUND",
  "EDUCATION",
  "VEHICLE",
  "TRAVEL",
  "CONSTRUCTION",
  "INVESTMENT",
  "OTHER",
]);
const projectStatus = z.enum([
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "ARCHIVED",
  "PLANNED",
]);
const command = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("project"),
    status: projectStatus.default("ACTIVE"),
    ...info,
    startDate: date,
    endDate: date.optional(),
    budgetAmountMinor: money.optional(),
  }),
  z.strictObject({
    op: z.literal("phase"),
    id,
    status: projectStatus,
  }),
  z.strictObject({
    op: z.literal("goal"),
    ...info,
    targetDate: date.optional(),
    targetAmountMinor: money,
    type: goalType,
  }),
  z.strictObject({
    op: z.literal("editGoal"),
    id,
    name,
    type: goalType,
    targetDate: date.nullable(),
    targetAmountMinor: money,
    description: z.string().trim().max(1000),
  }),
  z.strictObject({ op: z.literal("debtDue"), id, due: date.nullable() }),
  z.strictObject({
    op: z.literal("reserve"),
    id,
    accountId: id,
    amount: money,
    release: z.boolean(),
  }),
  z.strictObject({
    op: z.literal("debt"),
    name,
    accountId: id,
    original: money,
    rate: z
      .string()
      .regex(/^\d{1,3}([.]\d{1,4})?$/)
      .optional(),
    minimum: money.optional(),
    due: date.optional(),
  }),
  z.strictObject({
    op: z.literal("repayCard"),
    id,
    accountId: id,
    amount: money,
  }),
  z.strictObject({ op: z.literal("pay"), id, accountId: id, amount: money }),
  z.strictObject({
    op: z.literal("schedule"),
    accountId: id,
    financialProfileId: id,
    categoryId: id,
    subCategoryId: id.optional(),
    paymentCardId: id.optional(),
    description: name,
    amountMinor: money,
    startDate: date,
    endDate: date.optional(),
    frequency: z.enum([
      "ONCE",
      "WEEKLY",
      "BIWEEKLY",
      "MONTHLY",
      "QUARTERLY",
      "YEARLY",
    ]),
  }),
  z.strictObject({
    op: z.literal("occurrence"),
    id,
    due: date,
    action: z.enum(["POSTED", "SKIPPED", "CANCELLED"]),
  }),
]);
// Jour contractuel du cycle, sans déduire un montant de relevé.
export function nextCycleDay(day: number | null, today: Date) {
  if (day === null) return null;
  const year = today.getUTCFullYear(),
    month = today.getUTCMonth();
  const at = (m: number) => {
    const last = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, m, Math.min(last, day)))
      .toISOString()
      .slice(0, 10);
  };
  const current = at(month);
  return current < today.toISOString().slice(0, 10) ? at(month + 1) : current;
}

export { advance } from "../services/calendar.js";
type Tx = Prisma.TransactionClient;
async function active(tx: Tx, userId: string, id: string) {
  const a = await tx.financialAccount.findFirst({
    where: {
      userId,
      id,
      isActive: true,
      openingBalanceDate: { lte: new Date() },
      currency: { isActive: true },
      financialProfile: { isActive: true },
    },
  });
  check(a, "Compte indisponible ou suivi non commencé.");
  return a;
}
planning.post("/planning", async (req, res) => {
  const userId = await getCurrentUserId(),
    v = parse(command, req.body),
    now = new Date();
  await prisma.$transaction(async (tx) => {
    const audit = (
      entityType: AuditEntityType,
      entityId: string,
      action: "CREATE" | "UPDATE" = "CREATE",
    ) => tx.auditLog.create({ data: { userId, entityType, entityId, action } });
    if ("endDate" in v && v.endDate)
      check(v.endDate >= v.startDate, "La fin précède le début.");
    if ("financialProfileId" in v && v.financialProfileId)
      check(
        await tx.financialProfile.findFirst({
          where: { id: v.financialProfileId, userId, isActive: true },
        }),
        "Profil indisponible.",
      );
    if ("currencyCode" in v)
      check(
        await tx.currency.findFirst({
          where: { code: v.currencyCode, isActive: true },
        }),
        "Devise indisponible.",
      );
    if (v.op === "project") {
      const { op, ...fields } = v;
      const p = await tx.project.create({
        data: { userId, ...fields },
      });
      await audit("PROJECT", p.id);
    } else if (v.op === "phase") {
      check(
        await tx.project.findFirst({ where: { userId, id: v.id } }),
        "Projet indisponible.",
      );
      await tx.project.update({
        where: { userId_id: { userId, id: v.id } },
        data: { status: v.status },
      });
      await audit("PROJECT", v.id, "UPDATE");
    } else if (v.op === "goal") {
      const { op, ...fields } = v;
      const g = await tx.financialGoal.create({ data: { userId, ...fields } });
      await audit("FINANCIAL_GOAL", g.id);
    } else if (v.op === "editGoal") {
      const { op, id, ...data } = v;
      const updated = await tx.financialGoal.updateMany({
        where: { userId, id },
        data,
      });
      check(updated.count === 1, "Objectif indisponible.");
      await audit("FINANCIAL_GOAL", id, "UPDATE");
    } else if (v.op === "debtDue") {
      const updated = await tx.debt.updateMany({
        where: { userId, id: v.id },
        data: { nextDueDate: v.due },
      });
      check(updated.count === 1, "Dette indisponible.");
      await audit("DEBT", v.id, "UPDATE");
    } else if (v.op === "reserve") {
      const g = await tx.financialGoal.findFirst({
        where: { userId, id: v.id },
      });
      const a = await tx.financialAccount.findFirst({
        where: { userId, id: v.accountId, type: "SAVINGS" },
      });
      check(
        g && a && g.currencyCode === a.currencyCode,
        "Choisissez un compte d’épargne de même devise.",
      );
      const sums = await tx.goalContribution.groupBy({
        by: ["financialGoalId"],
        where: { userId, accountId: a.id },
        _sum: { amountMinor: true },
      });
      if (v.release)
        check(
          (sums.find((s) => s.financialGoalId === g.id)?._sum.amountMinor ??
            0n) >= v.amount,
          "Réserve insuffisante pour cet objectif sur ce compte.",
        );
      else {
        check(
          !g.financialProfileId ||
            g.financialProfileId === a.financialProfileId,
          "Choisissez un compte du profil de cet objectif.",
        );
        await active(tx, userId, a.id);
        const balance =
          (await getAccountBalances(tx, userId, [a], now)).get(a.id) ?? 0n;
        check(
          balance - sums.reduce((s, r) => s + (r._sum.amountMinor ?? 0n), 0n) >=
            v.amount,
          "Épargne libre insuffisante.",
        );
      }
      const c = await tx.goalContribution.create({
        data: {
          userId,
          financialGoalId: g.id,
          accountId: a.id,
          currencyCode: g.currencyCode,
          amountMinor: v.release ? -v.amount : v.amount,
          contributionDate: now,
        },
      });
      await audit("GOAL_CONTRIBUTION", c.id);
    } else if (v.op === "debt") {
      const a = await active(tx, userId, v.accountId);
      check(
        ["CREDIT", "LIABILITY"].includes(a.type) &&
          !(await tx.debt.findFirst({
            where: { userId, linkedAccountId: a.id },
          })),
        "Choisissez un compte de crédit ou de passif sans dette associée.",
      );
      const d = await tx.debt.create({
        data: {
          userId,
          name: v.name,
          linkedAccountId: a.id,
          currencyCode: a.currencyCode,
          originalAmountMinor: v.original,
          annualInterestRate: v.rate,
          minimumPaymentMinor: v.minimum,
          nextDueDate: v.due,
          startDate: a.openingBalanceDate.toISOString().slice(0, 10),
        },
      });
      await audit("DEBT", d.id);
    } else if (v.op === "pay" || v.op === "repayCard") {
      const card =
        v.op === "repayCard"
          ? await tx.paymentCard.findFirst({
              where: { userId, id: v.id, type: "CREDIT" },
              select: { linkedAccountId: true },
            })
          : null;
      if (v.op === "repayCard") check(card, "Carte de crédit indisponible.");
      const d = await tx.debt.findFirst({
        where: {
          userId,
          ...(card ? { linkedAccountId: card.linkedAccountId } : { id: v.id }),
        },
      });
      const destination = card?.linkedAccountId ?? d?.linkedAccountId;
      check(destination, "Dette indisponible.");
      const a = await active(tx, userId, v.accountId),
        b = await active(tx, userId, destination);
      if (card)
        check(
          b.type === "CREDIT" && !["CREDIT", "LIABILITY"].includes(a.type),
          "Choisissez un compte de financement hors crédit et dette.",
        );
      check(
        a.id !== b.id && a.currencyCode === b.currencyCode,
        "Choisissez un autre compte de même devise.",
      );
      check(
        -((await getAccountBalances(tx, userId, [b], now)).get(b.id) ?? 0n) >=
          v.amount,
        "Montant supérieur au solde dû.",
      );
      const t = await tx.transfer.create({
        data: {
          userId,
          sourceAccountId: a.id,
          destinationAccountId: b.id,
          sourceCurrencyCode: a.currencyCode,
          destinationCurrencyCode: b.currencyCode,
          sourceAmountMinor: v.amount,
          destinationAmountMinor: v.amount,
          transferDate: now,
          postedAt: now,
          status: "POSTED",
          exchangeRate: "1",
          description: d?.name ?? "Remboursement de carte",
        },
      });
      await audit("TRANSFER", t.id);
      if (d) {
        const p = await tx.debtPayment.create({
          data: {
            userId,
            debtId: d.id,
            transferId: t.id,
            accountId: b.id,
            currencyCode: b.currencyCode,
            principalAmountMinor: v.amount,
          },
        });
        await audit("DEBT_PAYMENT", p.id);
      }
    } else if (v.op === "schedule") {
      const a = await active(tx, userId, v.accountId);
      const c = await tx.category.findFirst({
        where: { userId, id: v.categoryId, isActive: true },
      });
      check(c, "Catégorie indisponible.");
      await checkSubCategory(tx, userId, c.id, v.subCategoryId);
      if (v.paymentCardId)
        check(
          c.type === "EXPENSE" &&
            (await tx.paymentCard.findFirst({
              where: {
                userId,
                id: v.paymentCardId,
                linkedAccountId: a.id,
                isActive: true,
              },
            })),
          "Carte indisponible.",
        );
      check(
        v.startDate >= a.openingBalanceDate.toISOString().slice(0, 10),
        "Date antérieure au suivi.",
      );
      const { op, ...fields } = v;
      const s = await tx.scheduledTransaction.create({
        data: {
          ...fields,
          userId,
          currencyCode: a.currencyCode,
          type: c.type,
          nextDueDate: v.startDate,
          timeZone: "UTC",
        },
      });
      await audit("SCHEDULED_TRANSACTION", s.id);
    } else {
      const s = await tx.scheduledTransaction.findFirst({
        where: { userId, id: v.id, isActive: true, nextDueDate: v.due },
      });
      check(s, "Échéance déjà traitée ou indisponible.");
      let transactionId: string | undefined;
      if (v.action === "POSTED") {
        const a = await active(tx, userId, s.accountId);
        const transactionDate = new Date(
          Math.max(+new Date(v.due), +a.openingBalanceDate),
        );
        check(transactionDate <= now, "Cette échéance est future.");
        check(
          (await tx.category.findFirst({
            where: { userId, id: s.categoryId, type: s.type, isActive: true },
          })) &&
            (await tx.financialProfile.findFirst({
              where: { userId, id: s.financialProfileId, isActive: true },
            })),
          "Profil ou catégorie indisponible.",
        );
        await checkSubCategory(tx, userId, s.categoryId, s.subCategoryId);
        if (s.paymentCardId)
          check(
            await tx.paymentCard.findFirst({
              where: {
                userId,
                id: s.paymentCardId,
                isActive: true,
                linkedAccountId: a.id,
              },
            }),
            "Carte inactive.",
          );
        const t = await tx.transaction.create({
          data: {
            userId,
            accountId: a.id,
            financialProfileId: s.financialProfileId,
            categoryId: s.categoryId,
            subCategoryId: s.subCategoryId,
            paymentCardId: s.paymentCardId,
            amountMinor: s.amountMinor,
            currencyCode: s.currencyCode,
            type: s.type,
            status: "POSTED",
            postedAt: now,
            transactionDate,
            description: s.description,
          },
        });
        transactionId = t.id;
        await audit("TRANSACTION", t.id);
      }
      const occurrence = await tx.scheduledOccurrence.create({
        data: {
          userId,
          scheduledTransactionId: s.id,
          dueDate: v.due,
          status: v.action,
          transactionId,
        },
      });
      await audit("SCHEDULED_OCCURRENCE", occurrence.id);
      const next =
        v.action === "CANCELLED"
          ? null
          : advance(s.startDate, v.due, s.frequency);
      const nextDueDate =
        next && (!s.endDate || next <= s.endDate) ? next : null;
      await tx.scheduledTransaction.update({
        where: { userId_id: { userId, id: s.id } },
        data: { nextDueDate, isActive: !!nextDueDate },
      });
      await audit("SCHEDULED_TRANSACTION", s.id, "UPDATE");
    }
  });
  res.json({ ok: true });
});
planning.get("/planning", async (_, res) => {
  const userId = await getCurrentUserId();
  const accounts = await prisma.financialAccount.findMany({
    where: { userId },
    include: { currency: true, financialProfile: { select: { name: true } } },
  });
  const asOf = new Date();
  const balances = await getAccountBalances(prisma, userId, accounts, asOf);
  const reserves = await prisma.goalContribution.groupBy({
    by: ["accountId", "financialGoalId"],
    where: { userId },
    _sum: { amountMinor: true },
  });
  const projects = await prisma.project.findMany({
    where: { userId },
    omit: { userId: true },
  });
  const costs = await prisma.transaction.groupBy({
    by: ["projectId", "categoryId"],
    where: {
      userId,
      status: "POSTED",
      type: "EXPENSE",
      projectId: { not: null },
      transactionDate: { lte: asOf },
    },
    _sum: { amountMinor: true },
  });
  const categories = await prisma.category.findMany({
    where: {
      userId,
      id: {
        in: [
          ...new Set(
            costs.flatMap((c) => (c.categoryId ? [c.categoryId] : [])),
          ),
        ],
      },
    },
    select: { id: true, name: true },
  });
  const names = new Map(categories.map((c) => [c.id, c.name]));
  const breakdowns = new Map<
    string,
    { categoryId: string | null; name: string; amountMinor: bigint }[]
  >();
  for (const c of costs) {
    if (!c.projectId) continue;
    const rows = breakdowns.get(c.projectId) ?? [];
    rows.push({
      categoryId: c.categoryId,
      name: (c.categoryId && names.get(c.categoryId)) || "Sans catégorie",
      amountMinor: c._sum.amountMinor ?? 0n,
    });
    breakdowns.set(c.projectId, rows);
  }
  const goals = await prisma.financialGoal.findMany({
    omit: { userId: true },
    where: { userId },
  });
  const emergencyIds = new Set(
    goals.filter((g) => g.type === "EMERGENCY_FUND").map((g) => g.id),
  );
  const debts = await prisma.debt.findMany({
    omit: { userId: true },
    where: { userId },
    include: {
      payments: {
        where: { transfer: { status: "POSTED", transferDate: { lte: asOf } } },
        select: { principalAmountMinor: true },
      },
    },
  });
  const schedules = await prisma.scheduledTransaction.findMany({
    omit: { userId: true },
    where: { userId, isActive: true },
    orderBy: { nextDueDate: "asc" },
    include: {
      category: { select: { name: true } },
      subCategory: { select: { name: true } },
      account: { select: { name: true } },
      paymentCard: { select: { nickname: true, last4: true } },
    },
  });
  const total = (rows: typeof reserves) =>
    rows.reduce((n, r) => n + (r._sum.amountMinor ?? 0n), 0n);
  res.json({
    asOf,
    accounts: accounts.map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      profile: a.financialProfile.name,
      profileId: a.financialProfileId,
      active: a.isActive,
      code: a.currencyCode,
      unit: a.currency.minorUnit,
      balance: balances.get(a.id) ?? 0n,
      emergency: total(
        reserves.filter(
          (r) => r.accountId === a.id && emergencyIds.has(r.financialGoalId),
        ),
      ),
      reserved: total(reserves.filter((r) => r.accountId === a.id)),
      limit: a.creditLimitMinor,
      due: a.paymentDueDay,
      nextPayment: nextCycleDay(a.paymentDueDay, asOf),
      nextClosing: nextCycleDay(a.statementClosingDay, asOf),
      closing: a.statementClosingDay,
    })),
    projects: projects.map((p) => {
      const breakdown = breakdowns.get(p.id) ?? [];
      breakdown.sort((a, b) =>
        a.amountMinor === b.amountMinor
          ? a.name.localeCompare(b.name, "fr")
          : a.amountMinor > b.amountMinor
            ? -1
            : 1,
      );
      return {
        ...p,
        breakdown,
        spent: breakdown.reduce((sum, row) => sum + row.amountMinor, 0n),
      };
    }),
    goals: goals.map((g) => ({
      ...g,
      reservedAccounts: reserves
        .filter(
          (r) => r.financialGoalId === g.id && (r._sum.amountMinor ?? 0n) > 0n,
        )
        .map((r) => r.accountId),
      saved: total(reserves.filter((r) => r.financialGoalId === g.id)),
    })),
    debts: debts.map(({ payments, ...d }) => ({
      ...d,
      paid: payments.reduce((n, p) => n + p.principalAmountMinor, 0n),
    })),
    schedules,
  });
});

planning.get("/planning/history", async (req, res) => {
  const userId = await getCurrentUserId();
  const { page } = parse(
    z.strictObject({
      page: z.coerce.number().int().min(1).max(100000).default(1),
    }),
    req.query,
  );
  const where = { userId };
  const [total, items] = await prisma.$transaction([
    prisma.scheduledOccurrence.count({ where }),
    prisma.scheduledOccurrence.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * 10,
      take: 10,
      select: {
        id: true,
        status: true,
        dueDate: true,
        createdAt: true,
        transactionId: true,
        scheduledTransaction: {
          select: {
            description: true,
            amountMinor: true,
            currencyCode: true,
            type: true,
            frequency: true,
            account: { select: { name: true } },
            paymentCard: { select: { nickname: true, last4: true } },
          },
        },
      },
    }),
  ]);
  res.json({ items, total, pages: Math.ceil(total / 10) });
});
planning.get("/planning/contributions", async (req, res) => {
  const userId = await getCurrentUserId();
  const { goalId, page } = parse(
    z.strictObject({
      goalId: id,
      page: z.coerce.number().int().min(1).max(100000).default(1),
    }),
    req.query,
  );
  const where = { userId, financialGoalId: goalId };
  const [total, items] = await prisma.$transaction([
    prisma.goalContribution.count({ where }),
    prisma.goalContribution.findMany({
      where,
      orderBy: [{ contributionDate: "desc" }, { id: "desc" }],
      skip: (page - 1) * 10,
      take: 10,
      select: {
        id: true,
        amountMinor: true,
        contributionDate: true,
        account: { select: { name: true } },
      },
    }),
  ]);
  res.json({ total, items });
});
