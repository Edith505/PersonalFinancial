import { Router } from "express";
import { z } from "zod";
import { prisma } from "../config/database.js";
import { getCurrentUserId } from "../services/currentUser.service.js";
import { AppError } from "../utils/AppError.js";

export const management = Router();
const name = z.string().trim().min(1).max(100).normalize();
const id = z.string().trim().min(1).max(100);
export function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success)
    throw new AppError(
      400,
      "INVALID_INPUT",
      "Vérifiez les champs et les formats saisis.",
    );
  return result.data;
}
export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new AppError(409, "CONFLICT", message);
}
management.patch("/credit/:id", async (req, res) => {
  const userId = await getCurrentUserId(),
    key = parse(id, req.params.id);
  const day = z.number().int().min(1).max(31).nullable();
  const data = parse(
    z.strictObject({
      creditLimitMinor: z
        .string()
        .regex(/^[1-9]\d{0,11}$/)
        .transform(BigInt)
        .nullable(),
      paymentDueDay: day,
      statementClosingDay: day,
    }),
    req.body,
  );
  await prisma.$transaction(async (tx) => {
    check(
      await tx.financialAccount.findFirst({
        where: { userId, id: key, type: "CREDIT" },
      }),
      "Compte de crédit introuvable.",
    );
    await tx.financialAccount.update({
      where: { userId_id: { userId, id: key } },
      data,
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: "UPDATE",
        entityType: "FINANCIAL_ACCOUNT",
        entityId: key,
      },
    });
  });
  res.json({ ok: true });
});
management.get("/settings", async (_, res) => {
  const userId = await getCurrentUserId();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      displayName: true,
      email: true,
      setting: {
        select: { defaultCurrencyCode: true, defaultFinancialProfileId: true },
      },
    },
  });
  const currencies = await prisma.currency.findMany({
    where: { isActive: true },
    select: { code: true, minorUnit: true },
  });
  const profiles = await prisma.financialProfile.findMany({
    where: { userId, isActive: true },
    select: { id: true, name: true },
  });
  res.json({ ...user, currencies, profiles });
});
management.patch("/settings", async (req, res) => {
  const userId = await getCurrentUserId();
  const { displayName, email, ...data } = parse(
    z.strictObject({
      displayName: name,
      email: z.email().max(254).nullable(),
      defaultCurrencyCode: z.string().length(3),
      defaultFinancialProfileId: id.nullable(),
    }),
    req.body,
  );
  await prisma.$transaction(async (tx) => {
    check(
      await tx.currency.findFirst({
        where: { code: data.defaultCurrencyCode, isActive: true },
      }),
      "Devise indisponible.",
    );
    if (data.defaultFinancialProfileId)
      check(
        await tx.financialProfile.findFirst({
          where: { userId, id: data.defaultFinancialProfileId, isActive: true },
        }),
        "Profil indisponible.",
      );
    await tx.user.update({
      where: { id: userId },
      data: { displayName, email },
    });
    const setting = await tx.setting.upsert({
      where: { userId },
      create: { userId, ...data, locale: "fr-CA", timeZone: "UTC" },
      update: data,
    });
    await tx.auditLog.create({
      data: {
        userId,
        entityId: setting.id,
        entityType: "SETTING",
        action: "UPDATE",
      },
    });
  });
  res.json({ ok: true });
});
for (const kind of ["profiles", "categories"]) {
  management.patch("/" + kind + "/:id", async (req, res) => {
    const userId = await getCurrentUserId(),
      key = parse(id, req.params.id);
    const profile = kind === "profiles";
    const data = parse(
      z.strictObject({
        name,
        isActive: z.boolean(),
        description: z.string().trim().max(1000).nullable().optional(),
      }),
      req.body,
    );
    const where = { userId_id: { userId, id: key } };
    await prisma.$transaction(async (tx) => {
      const current = profile
        ? await tx.financialProfile.findUnique({ where })
        : await tx.category.findUnique({ where });
      check(current, "Élément indisponible.");
      if (profile) {
        if (!data.isActive && current.isActive) {
          check(
            !(await tx.financialProfile.findFirst({
              where: {
                userId,
                id: key,
                OR: [
                  { accounts: { some: { isActive: true } } },
                  { defaultForSettings: { some: {} } },
                  { scheduledTransactions: { some: { isActive: true } } },
                  { budgets: { some: { isActive: true } } },
                  {
                    projects: {
                      some: { status: { in: ["ACTIVE", "PLANNED", "PAUSED"] } },
                    },
                  },
                  {
                    financialGoals: {
                      some: { status: { in: ["ACTIVE", "PAUSED"] } },
                    },
                  },
                ],
              },
            })),
            "Ce profil est utilisé par défaut ou par un élément actif.",
          );
        }
        await tx.financialProfile.update({ where, data });
      } else {
        check(
          "type" in current && data.description === undefined,
          "Catégorie invalide.",
        );
        check(
          !(await tx.category.findFirst({
            where: {
              userId,
              type: current.type,
              name: data.name,
              id: { not: key },
            },
          })),
          "Ce nom existe déjà.",
        );
        if (!data.isActive)
          check(
            !(await tx.scheduledTransaction.findFirst({
              where: { userId, categoryId: key, isActive: true },
            })),
            "Une échéance utilise cette catégorie.",
          );
        await tx.category.update({
          where,
          data: { name: data.name, isActive: data.isActive },
        });
      }
      await tx.auditLog.create({
        data: {
          userId,
          entityId: key,
          entityType: profile ? "FINANCIAL_PROFILE" : "CATEGORY",
          action:
            current.isActive === data.isActive
              ? "UPDATE"
              : data.isActive
                ? "REACTIVATE"
                : "DEACTIVATE",
        },
      });
    });
    res.json({ ok: true });
  });
}
