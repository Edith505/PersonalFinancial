import { env } from "../src/config/env.js";

if (env.DATABASE_URL !== "file:./prisma/personal.db") {
  throw new Error("Initialisation réservée à personal.db.");
}

const { prisma } = await import("../src/config/database.js");
const userId = "c000000000000000000000001";
try {
  await prisma.$transaction(async (tx) => {
    if (await tx.user.count()) {
      throw new Error("La base est déjà utilisée. Aucune modification.");
    }
    await tx.user.create({ data: { id: userId, displayName: "Utilisateur local" } });
    await tx.currency.createMany({ data: [
      { code: "CAD", name: "Dollar canadien", minorUnit: 2 },
      { code: "MGA", name: "Ariary malgache", minorUnit: 2 },
    ] });
    const profile = await tx.financialProfile.create({ data: { userId, name: "Personnel" } });
    await tx.setting.create({ data: {
      userId, defaultFinancialProfileId: profile.id, defaultCurrencyCode: "CAD",
      locale: "fr-CA", timeZone: "America/Toronto", theme: "SYSTEM", dateFormat: "YYYY_MM_DD"
    } });
  });
  console.log("Espace personnel initialisé, sans opération fictive.");
} finally {
  await prisma.$disconnect();
}
