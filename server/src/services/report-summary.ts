import { prisma } from "../config/database.js";
import { getAccountBalances } from "./account-balances.js";

type Filters = {
  currencyCode: string;
  accountId?: string;
  financialProfileId?: string;
  categoryId?: string;
  projectId?: string;
};
type Line = { labels: string[]; amounts: (bigint | null)[] };

export async function summarize(
  userId: string,
  kind: "accounts" | "debts" | "savings" | "projects" | "budgets",
  filters: Filters,
  start: Date,
  end: Date,
) {
  const { currencyCode, financialProfileId, accountId, categoryId, projectId } =
    filters;
  const scope = { userId, currencyCode, financialProfileId };
  const from = start.toISOString().slice(0, 10),
    to = end.toISOString().slice(0, 10);
  const lines: Line[] = [];
  return prisma.$transaction(async (tx) => {
    if (kind === "budgets") {
      const periods = await tx.budgetPeriod.findMany({
        where: {
          userId,
          budget: scope,
          startDate: { lte: to },
          endDate: { gt: from },
          timeZone: "UTC",
        },
        orderBy: { startDate: "asc" },
        select: {
          startDate: true,
          budget: {
            select: {
              name: true,
              financialProfileId: true,
              financialProfile: { select: { name: true } },
            },
          },
          items: {
            where: { categoryId },
            select: {
              categoryId: true,
              amountMinor: true,
              category: { select: { name: true } },
            },
          },
        },
      });
      const expenses = await tx.transaction.findMany({
        where: {
          userId,
          currencyCode,
          financialProfileId,
          categoryId,
          status: "POSTED",
          type: "EXPENSE",
          transactionDate: { gte: start, lte: end },
        },
        select: {
          categoryId: true,
          financialProfileId: true,
          amountMinor: true,
          transactionDate: true,
        },
      });
      const amounts = new Map<string, bigint>();
      for (const e of expenses) {
        for (const profile of new Set([null, e.financialProfileId])) {
          const key = JSON.stringify([
            e.transactionDate.toISOString().slice(0, 7),
            profile,
            e.categoryId,
          ]);
          amounts.set(key, (amounts.get(key) ?? 0n) + e.amountMinor);
        }
      }
      for (const p of periods)
        for (const item of p.items) {
          const month = p.startDate.slice(0, 7);
          const spent =
            amounts.get(
              JSON.stringify([
                month,
                p.budget.financialProfileId,
                item.categoryId,
              ]),
            ) ?? 0n;
          lines.push({
            labels: [
              month,
              p.budget.name,
              p.budget.financialProfile?.name ?? "Tous",
              item.category.name,
            ],
            amounts: [item.amountMinor, spent, item.amountMinor - spent],
          });
        }
      return {
        columns: [
          "Mois",
          "Budget",
          "Profil",
          "Catégorie",
          "Plafond mensuel",
          "Dépenses",
          "Écart",
        ],
        lines,
        note: "Plafonds mensuels complets comparés aux dépenses de la période. Une catégorie peut figurer dans plusieurs budgets. Les totaux portent sur les lignes budgétaires.",
      };
    }
    if (kind === "projects") {
      const projects = await tx.project.findMany({
        where: { ...scope, id: projectId, startDate: { lte: to } },
        select: {
          id: true,
          name: true,
          budgetAmountMinor: true,
          financialProfile: { select: { name: true } },
        },
      });
      const sums = async (since?: Date) =>
        new Map(
          (
            await tx.transaction.groupBy({
              by: ["projectId"],
              where: {
                userId,
                currencyCode,
                projectId: projectId ?? { not: null },
                status: "POSTED",
                type: "EXPENSE",
                transactionDate: { gte: since, lte: end },
              },
              _sum: { amountMinor: true },
            })
          ).map((x) => [x.projectId, x._sum.amountMinor ?? 0n]),
        );
      const period = await sums(start),
        all = await sums();
      for (const p of projects) {
        const total = all.get(p.id) ?? 0n;
        lines.push({
          labels: [p.name, p.financialProfile?.name ?? "Tous"],
          amounts: [
            p.budgetAmountMinor,
            period.get(p.id) ?? 0n,
            total,
            p.budgetAmountMinor === null ? null : p.budgetAmountMinor - total,
          ],
        });
      }
      return {
        columns: [
          "Projet",
          "Profil",
          "Budget",
          "Sur la période",
          "Cumul",
          "Reste",
        ],
        lines,
        note: "Cumul depuis le début du suivi. Les projets sans budget sont exclus des totaux de budget et de reste.",
      };
    }
    const accounts = await tx.financialAccount.findMany({
      where: {
        ...scope,
        id: accountId,
        openingBalanceDate: { lte: end },
        ...(kind === "savings" ? { type: "SAVINGS" } : {}),
      },
      select: {
        id: true,
        name: true,
        openingBalanceDate: true,
        openingBalanceMinor: true,
        financialProfile: { select: { name: true } },
      },
    });
    const balances = await getAccountBalances(tx, userId, accounts, end);
    if (kind === "debts") {
      const debts = await tx.debt.findMany({
        where: {
          userId,
          linkedAccountId: { in: accounts.map((a) => a.id) },
          startDate: { lte: to },
        },
        select: {
          name: true,
          linkedAccountId: true,
          originalAmountMinor: true,
          linkedAccount: { select: { name: true } },
          payments: {
            where: {
              transfer: {
                status: "POSTED",
                transferDate: { gte: start, lte: end },
              },
            },
            select: { principalAmountMinor: true },
          },
        },
      });
      for (const d of debts) {
        const due = -(balances.get(d.linkedAccountId) ?? 0n);
        lines.push({
          labels: [d.name, d.linkedAccount.name],
          amounts: [
            d.originalAmountMinor,
            d.payments.reduce((n, p) => n + p.principalAmountMinor, 0n),
            due > 0n ? due : 0n,
          ],
        });
      }
      return {
        columns: [
          "Dette",
          "Compte",
          "Capital initial",
          "Remboursé",
          "Solde dû",
        ],
        lines,
        note: "Capital remboursé sur la période et solde dû à la clôture.",
      };
    }
    const initial = await getAccountBalances(
      tx,
      userId,
      accounts,
      new Date(+start - 1),
    );
    const reserved = new Map<string, bigint>();
    if (kind === "savings") {
      for (const r of await tx.goalContribution.groupBy({
        by: ["accountId"],
        where: { userId, currencyCode, contributionDate: { lte: end } },
        _sum: { amountMinor: true },
      }))
        reserved.set(r.accountId, r._sum.amountMinor ?? 0n);
    }
    for (const a of accounts) {
      const before = initial.get(a.id) ?? 0n,
        after = balances.get(a.id) ?? 0n,
        saved = reserved.get(a.id) ?? 0n;
      lines.push({
        labels: [a.name, a.financialProfile.name],
        amounts:
          kind === "savings"
            ? [after, after - before, saved, after - saved]
            : [before, after - before, after],
      });
    }
    return {
      columns:
        kind === "savings"
          ? [
              "Compte",
              "Profil",
              "Solde final",
              "Variation",
              "Réservé",
              "Disponible",
            ]
          : ["Compte", "Profil", "Avant période", "Variation", "Solde final"],
      lines,
      note: "Variation des soldes avec ouvertures et virements. Clôture limitée à la date de génération.",
    };
  });
}
