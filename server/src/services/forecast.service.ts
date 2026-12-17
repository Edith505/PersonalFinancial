import { prisma } from "../config/database.js";
import { AppError } from "../utils/AppError.js";
import { advance } from "./calendar.js";
import { getAccountBalances } from "./account-balances.js";

type Scope = {
  month: string;
  currencyCode: string;
  financialProfileId?: string | undefined;
};

export async function forecast(
  userId: string,
  { month, currencyCode, financialProfileId }: Scope,
) {
  const now = new Date();
  if (month < now.toISOString().slice(0, 7))
    throw new AppError(
      400,
      "PAST_MONTH",
      "Choisissez le mois courant ou un mois futur.",
    );
  const end = new Date(month + "-01");
  end.setUTCMonth(end.getUTCMonth() + 1);
  const exclusive = end.toISOString().slice(0, 10);
  return prisma.$transaction(async (tx) => {
    const accounts = await tx.financialAccount.findMany({
      where: {
        userId,
        isActive: true,
        currencyCode,
        type: { not: "INVESTMENT" },
        openingBalanceDate: { lte: now },
        ...(financialProfileId ? { financialProfileId } : {}),
      },
      select: {
        id: true,
        type: true,
        openingBalanceMinor: true,
        openingBalanceDate: true,
      },
    });
    const balances = await getAccountBalances(tx, userId, accounts, now);
    let funds = 0n,
      obligations = 0n;
    for (const account of accounts) {
      const balance = balances.get(account.id) ?? 0n;
      if (account.type === "CREDIT" || account.type === "LIABILITY")
        obligations += balance;
      else funds += balance;
    }
    const ids = { in: accounts.map((a) => a.id) };
    const saved = await tx.goalContribution.aggregate({
      where: { userId, accountId: ids },
      _sum: { amountMinor: true },
    });
    const reserved = saved._sum.amountMinor ?? 0n;
    // Les frais de virement sont des transactions distinctes.
    const movements = await tx.transaction.groupBy({
      by: ["type"],
      where: {
        userId,
        accountId: ids,
        transactionDate: { lt: end },
        OR: [
          { status: "PENDING" },
          { status: "POSTED", transactionDate: { gt: now } },
        ],
      },
      _sum: { amountMinor: true },
    });
    let income = 0n,
      expenses = 0n;
    for (const row of movements) {
      const amount = row._sum.amountMinor ?? 0n;
      if (row.type === "EXPENSE") expenses += amount;
      else income += amount;
    }
    const schedules = await tx.scheduledTransaction.findMany({
      where: {
        userId,
        accountId: ids,
        isActive: true,
        nextDueDate: { lt: exclusive },
      },
      select: {
        startDate: true,
        nextDueDate: true,
        endDate: true,
        frequency: true,
        type: true,
        amountMinor: true,
        occurrences: {
          where: {
            OR: [
              { status: { not: "PLANNED" } },
              { transactionId: { not: null } },
            ],
          },
          select: { dueDate: true },
        },
      },
    });
    for (const schedule of schedules) {
      const handled = new Set(schedule.occurrences.map((o) => o.dueDate));
      let due = schedule.nextDueDate;
      while (
        due &&
        due < exclusive &&
        (!schedule.endDate || due <= schedule.endDate)
      ) {
        if (!handled.has(due)) {
          if (schedule.type === "EXPENSE") expenses += schedule.amountMinor;
          else income += schedule.amountMinor;
        }
        due = advance(schedule.startDate, due, schedule.frequency);
      }
    }
    // Le principal est déjà inclus dans le solde signé de la dette.
    // Un remboursement interne annule donc sa propre sortie de trésorerie.
    const transfers = await tx.transfer.findMany({
      where: {
        userId,
        transferDate: { lt: end },
        AND: [
          { OR: [{ sourceAccountId: ids }, { destinationAccountId: ids }] },
          {
            OR: [
              { status: "PENDING" },
              { status: "POSTED", transferDate: { gt: now } },
            ],
          },
        ],
      },
      select: {
        sourceAccountId: true,
        destinationAccountId: true,
        sourceAmountMinor: true,
        destinationAmountMinor: true,
      },
    });
    let netTransfers = 0n;
    for (const t of transfers) {
      if (balances.has(t.sourceAccountId)) netTransfers -= t.sourceAmountMinor;
      if (balances.has(t.destinationAccountId))
        netTransfers += t.destinationAmountMinor;
    }
    return {
      accountCount: accounts.length,
      funds,
      obligations,
      income,
      expenses,
      netTransfers,
      reserved,
      available:
        funds + obligations + income - expenses + netTransfers - reserved,
    };
  });
}
