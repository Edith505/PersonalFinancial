import { Router } from "express";
import { z } from "zod";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { prisma } from "../config/database.js";
import { parse, check } from "./management.js";
import type { Prisma } from "../generated/prisma/client.js";
export const reports = Router();
const optional = z.string().min(1).max(100).optional();
const query = z.strictObject({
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
  res.json({ accounts, profiles, projects, cards, categories, currencies });
});
reports.get("/", async (req, res) => {
  const userId = await getCurrentUserId();
  const { from, to, ...filters } = parse(query, req.query);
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
  const where: Prisma.TransactionWhereInput = {
    userId,
    status: "POSTED",
    transactionDate: { gte: start, lt: end, lte: new Date() },
    type: { in: ["INCOME", "EXPENSE"] },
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
      category: { select: { name: true } },
      account: { select: { name: true } },
      paymentCard: { select: { nickname: true, last4: true } },
      financialProfile: { select: { name: true } },
      project: { select: { name: true } },
    },
  });
  check(
    rows.length <= 2000,
    "Plus de 2 000 opérations. Réduisez la période pour obtenir un rapport complet.",
  );
  res.json({ rows, unit: currency.minorUnit, created: new Date() });
});
