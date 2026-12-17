import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { env } from "../src/config/env.js";

// Diagnostic local uniquement. Ce contrôle ne donne aucun droit de connexion.
const personal = env.DATABASE_URL === "file:./prisma/personal.db";
const filename = personal ? "personal.db" : "demo.db";
const path = fileURLToPath(new URL("./" + filename, import.meta.url));
const db = new DatabaseSync(path, { readOnly: true });

try {
  db.exec("BEGIN");
  if (db.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
      db.prepare("PRAGMA foreign_key_check").get()) {
    throw new Error("Intégrité SQLite à vérifier avant toute initialisation.");
  }
  const users = db.prepare('SELECT id, passwordHash IS NOT NULL AS active FROM "User" LIMIT 2').all();
  const profiles = db.prepare('SELECT count(*) AS n FROM "FinancialProfile"').get()?.n;
  console.log("Base locale", filename);
  console.log("Profils financiers", profiles);
  if (users.length > 1 || (users.length === 1 && users[0].id !== "c000000000000000000000001")) {
    throw new Error("Propriétaire ambigu ou inattendu. Association automatique interdite.");
  }
  if (users[0]?.active) {
    console.log("Compte déjà activé. Inscription fermée.");
  } else if (!personal) {
    console.log("Base de démonstration. Séparer les données avant toute activation du propriétaire.");
  } else if (!users.length) {
    console.log("Base personnelle sans utilisateur. Initialisation du premier propriétaire à prévoir.");
  } else {
    console.log("Propriétaire local unique. Conserver son identifiant et ses relations lors de la migration.");
  }
} finally {
  db.close();
}
