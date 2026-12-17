import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "../generated/prisma/client.js";
import { prisma } from "../config/database.js";

export const digest = (code: string) =>
  createHash("sha256").update(code).digest("hex");

export async function initialOwner(db: Prisma.TransactionClient) {
  const rows = await db.user.findMany({
    take: 2,
    select: { id: true, passwordHash: true },
  });
  return rows.length === 1 && !rows[0].passwordHash ? rows[0].id : null;
}

export function issueSetupCode() {
  return prisma.$transaction(async (tx) => {
    if (!(await initialOwner(tx)))
      throw new Error("Initialisation indisponible.");
    const code = randomBytes(24).toString("base64url");
    const data = {
      digest: digest(code),
      expiresAt: new Date(Date.now() + 10 * 60_000),
    };
    await tx.ownerSetup.upsert({
      where: { id: 1 },
      create: { id: 1, ...data },
      update: data,
    });
    return code;
  });
}
