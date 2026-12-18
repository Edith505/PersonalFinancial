import { summarize } from "../services/report-summary.js";
import { Router } from "express";
import { z } from "zod";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { prisma } from "../config/database.js";
import { parse, check } from "./management.js";
import type { Prisma } from "../generated/prisma/client.js";
export const reports = Router();
const optional = z.string().min(1).max(100).optional();
const query = z.strictObject({
  kind: z
    .enum(["accounts", "debts", "savings", "budgets", "projects", "cards"])
    .optional(),
  from: z.iso.date(),
  to: z.iso.date(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
  accountId: optional,
  financialProfileId: optional,
  paymentCardId: optional,
  categoryId: optional,
  projectId: optional,
  type: z.enum(["INCOME", "EXPENSE"]).optional(),
});
reports.get("/options", async (_, res) => {
  const userId = await getCurrentUserId();
  const where = { userId },
    select = { id: true, name: true };
  const accounts = await prisma.financialAccount.findMany({
    where,
    select: { ...select, currencyCode: true },
  });
  const profiles = await prisma.financialProfile.findMany({ where, select });
  const projects = await prisma.project.findMany({ where, select });
  const cards = await prisma.paymentCard.findMany({
    where,
    select: { id: true, nickname: true, last4: true },
  });
  const categories = await prisma.category.findMany({
    where,
    select: { ...select, type: true },
  });
  const currencies = await prisma.currency.findMany({ select: { code: true } });
  const owner = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { displayName: true },
  });
  res.json({
    owner: owner.displayName,
    accounts,
    profiles,
    projects,
    cards,
    categories,
    currencies,
  });
});
reports.get("/", async (req, res) => {
  const userId = await getCurrentUserId();
  const { from, to, kind, ...filters } = parse(query, req.query);
  const start = new Date(from),
    end = new Date(+new Date(to) + 86400000);
  check(
    from <= to && +end - +start <= 366 * 86400000,
    "Choisissez une période de 1 à 366 jours.",
  );
  const currency = await prisma.currency.findUnique({
    where: { code: filters.currencyCode },
  });
  check(currency, "Devise inconnue.");
  const created = new Date();
  if (kind && kind !== "cards") {
    check(
      start <= created,
      "La période doit débuter au plus tard aujourd’hui.",
    );
    const { accountId, categoryId, paymentCardId, projectId, type } = filters;
    check(
      !type &&
        !paymentCardId &&
        (!projectId || kind === "projects") &&
        (!categoryId || kind === "budgets") &&
        (!accountId || !["projects", "budgets"].includes(kind)),
      "Filtres incompatibles avec ce rapport.",
    );
    const summary = await summarize(
      userId,
      kind,
      filters,
      start,
      new Date(Math.min(+created, +end - 1)),
    );
    res.json({ rows: [], summary, unit: currency.minorUnit, created });
    return;
  }
  const where: Prisma.TransactionWhereInput = {
    userId,
    status: "POSTED",
    transactionDate: { gte: start, lt: end, lte: created },
    type: { in: ["INCOME", "EXPENSE"] },
    ...(kind === "cards" ? { paymentCardId: { not: null } } : {}),
    ...filters,
  };
  const rows = await prisma.transaction.findMany({
    where,
    take: 2001,
    orderBy: [{ transactionDate: "asc" }, { id: "asc" }],
    select: {
      id: true,
      description: true,
      transactionDate: true,
      type: true,
      amountMinor: true,
      category: { select: { id: true, name: true } },
      account: { select: { id: true, name: true } },
      paymentCard: { select: { id: true, nickname: true, last4: true } },
      financialProfile: { select: { id: true, name: true } },
      project: { select: { id: true, name: true } },
    },
  });
  check(
    rows.length <= 2000,
    "Plus de 2 000 opérations. Réduisez la période pour obtenir un rapport complet.",
  );
  res.json({ rows, unit: currency.minorUnit, created });
});
