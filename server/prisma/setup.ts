import { prisma } from "../src/config/database.js";
import { env } from "../src/config/env.js";
import { issueSetupCode } from "../src/services/owner.js";

try {
  if (!process.stdout.isTTY) throw new Error("Terminal interactif requis.");
  const code = await issueSetupCode();
  console.log("Base", env.DATABASE_URL.endsWith("personal.db") ? "personnelle" : "de démonstration");
  console.log("Code privé à saisir dans FinTrack sous 10 minutes. Ne le partagez pas.");
  process.stdout.write(code + "\n");
} catch {
  console.error("Initialisation indisponible. Utilisez un terminal interactif et vérifiez la base et le propriétaire.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
