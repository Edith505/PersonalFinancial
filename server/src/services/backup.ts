import { DatabaseSync } from "node:sqlite";
import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
} from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { join, basename } from "node:path";
import { databasePath } from "../config/database.js";
import { AppError } from "../utils/AppError.js";

export const folder = join(homedir(), "FinTrack-sauvegardes");
export const source = basename(databasePath);
export const limit = 16 * 1024 * 1024;
const magic = "FT1.";
const tables = [
  "Currency",
  "FinancialProfile",
  "Category",
  "SubCategory",
  "FinancialAccount",
  "PaymentCard",
  "Project",
  "Budget",
  "BudgetPeriod",
  "BudgetItem",
  "FinancialGoal",
  "GoalContribution",
  "Debt",
  "Transaction",
  "Transfer",
  "DebtPayment",
  "ScheduledTransaction",
  "ScheduledOccurrence",
  "Setting",
  "AuditLog",
];
type Cell = string | null | bigint;
type Snapshot = {
  owner: string;
  source: string;
  created: string;
  schema: string;
  rows: Record<string, Cell[][]>;
};
type Key = { salt: Buffer; key: Buffer };
function ensure(ok: unknown): asserts ok {
  if (!ok) throw new Error("Invalid snapshot");
}
export function derive(phrase: string, salt = randomBytes(16)): Promise<Key> {
  return new Promise((resolve, reject) =>
    scrypt(
      phrase,
      salt,
      32,
      { N: 65536, r: 8, p: 1, maxmem: 96 * 1024 * 1024 },
      (e, key) => (e ? reject(e) : resolve({ salt, key })),
    ),
  );
}
function encode(snapshot: Snapshot, { key, salt }: Key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(magic));
  const data = JSON.stringify(snapshot, (_, v) =>
    typeof v === "bigint" ? { integer: String(v) } : v,
  );
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  const file =
    magic +
    Buffer.concat([salt, iv, cipher.getAuthTag(), body]).toString("base64");
  if (file.length > limit)
    throw new AppError(413, "BACKUP_SIZE", "La sauvegarde dépasse 16 Mio.");
  return file;
}
function decode(file: string, key: Buffer): Snapshot {
  const raw = Buffer.from(file.slice(magic.length), "base64");
  ensure(file === magic + raw.toString("base64") && raw.length > 44);
  const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(16, 28));
  decipher.setAAD(Buffer.from(magic));
  decipher.setAuthTag(raw.subarray(28, 44));
  const json = Buffer.concat([
    decipher.update(raw.subarray(44)),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(json, (_, v) =>
    v && typeof v === "object" && typeof v.integer === "string"
      ? BigInt(v.integer)
      : v,
  );
}
function schema(db: DatabaseSync) {
  const definitions = db
    .prepare(
      "SELECT type,name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' AND tbl_name != '_prisma_migrations' ORDER BY type DESC,name",
    )
    .all();
  const expected = new Set([...tables, "User", "OwnerSetup"]);
  for (const d of definitions)
    if (d.type === "table") ensure(expected.delete(String(d.name)));
  ensure(!expected.size);
  const sql = definitions
    .filter((d) => d.type === "table" || d.type === "index")
    .map((d) => String(d.sql))
    .join(";\n");
  return { sql, hash: createHash("sha256").update(sql).digest("hex") };
}
function integrity(db: DatabaseSync) {
  ensure(
    db.prepare("PRAGMA integrity_check").get()?.integrity_check === "ok" &&
      !db.prepare("PRAGMA foreign_key_check").get(),
  );
}
function apply(db: DatabaseSync, data: Snapshot) {
  db.exec("PRAGMA defer_foreign_keys=ON");
  for (const table of [...tables].reverse())
    db.exec('DELETE FROM "' + table + '"');
  for (const table of tables) {
    const columns = db.prepare('PRAGMA table_info("' + table + '")').all();
    const owner = columns.findIndex((c) => c.name === "userId");
    const insert = db.prepare(
      'INSERT INTO "' +
        table +
        '" VALUES (' +
        columns.map(() => "?").join(",") +
        ")",
    );
    ensure(Array.isArray(data.rows[table]));
    for (const row of data.rows[table]) {
      ensure(
        Array.isArray(row) &&
          row.length === columns.length &&
          (table === "Currency" || row[owner] === data.owner),
      );
      ensure(
        row.every(
          (x) => typeof x === "string" || x === null || typeof x === "bigint",
        ),
      );
      insert.run(...row);
    }
  }
  integrity(db);
}
function validate(
  data: Snapshot,
  owner: string,
  local: ReturnType<typeof schema>,
) {
  ensure(
    data.source === source &&
      data.owner === owner &&
      data.schema === local.hash &&
      new Date(data.created).toISOString() === data.created,
  );
  const test = new DatabaseSync(":memory:");
  try {
    test.exec(local.sql);
    test
      .prepare(
        'INSERT INTO "User" (id,displayName,updatedAt) VALUES (?, ?,CURRENT_TIMESTAMP)',
      )
      .run(owner, "Test");
    test.exec("BEGIN");
    apply(test, data);
    test.exec("COMMIT");
  } finally {
    test.close();
  }
}
function transaction<T>(
  owner: string,
  version: number,
  write: boolean,
  run: (db: DatabaseSync, local: ReturnType<typeof schema>) => T,
) {
  const db = new DatabaseSync(databasePath, { readOnly: !write });
  try {
    db.exec(write ? "BEGIN IMMEDIATE" : "BEGIN");
    const users = db.prepare('SELECT id,authVersion FROM "User"').all();
    if (
      users.length !== 1 ||
      users[0].id !== owner ||
      users[0].authVersion !== version
    )
      throw new AppError(
        409,
        "BACKUP_OWNER",
        "Une base à propriétaire unique et une session valide sont nécessaires.",
      );
    const result = run(db, schema(db));
    db.exec("COMMIT");
    return result;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(
      409,
      "BACKUP_FAILED",
      "Opération annulée. Vérifiez la disponibilité et l’intégrité de la base SQLite.",
    );
  } finally {
    db.close();
  }
}
function save(
  db: DatabaseSync,
  local: ReturnType<typeof schema>,
  owner: string,
  secret: Key,
  reason: string,
) {
  integrity(db);
  const rows: Snapshot["rows"] = {};
  for (const table of tables) {
    const query = db.prepare('SELECT * FROM "' + table + '"');
    query.setReadBigInts(true);
    rows[table] = query.all().map((row) => Object.values(row) as Cell[]);
  }
  const created = new Date().toISOString();
  const encrypted = encode(
    { source, owner, created, schema: local.hash, rows },
    secret,
  );
  const name =
    [
      source.replace(".db", ""),
      reason,
      created.replace(/[:.]/g, "-"),
      randomBytes(6).toString("hex"),
    ].join("-") + ".fintrack";
  try {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const path = join(folder, name);
    writeFileSync(path + ".tmp", encrypted, {
      flag: "wx",
      mode: 0o600,
      flush: true,
    });
    const stored = readFileSync(path + ".tmp", "utf8");
    ensure(stored === encrypted);
    validate(decode(stored, secret.key), owner, local);
    renameSync(path + ".tmp", path);
    return name;
  } catch {
    throw new AppError(
      500,
      "BACKUP_WRITE",
      "Impossible de créer et vérifier le fichier. Vérifiez le dossier, les droits et l’espace disponible. Les données restent inchangées.",
    );
  }
}
export function backup(owner: string, version: number, key: Key, auto = false) {
  return transaction(owner, version, false, (db, local) =>
    save(db, local, owner, key, auto ? "auto" : "manuel"),
  );
}
export async function inspect(
  owner: string,
  version: number,
  file: string,
  phrase: string,
  restore: boolean,
) {
  const key = await derive(
    phrase,
    Buffer.from(file.slice(magic.length, magic.length + 24), "base64").subarray(
      0,
      16,
    ),
  );
  try {
    return transaction(owner, version, restore, (db, local) => {
      let data: Snapshot;
      try {
        data = decode(file, key.key);
        validate(data, owner, local);
      } catch {
        throw new AppError(
          400,
          "INVALID_ARCHIVE",
          "Phrase incorrecte, fichier altéré ou sauvegarde incompatible avec cette base.",
        );
      }
      let safety: string | undefined;
      if (restore) {
        safety = save(db, local, owner, key, "avant-restauration");
        apply(db, data);
        db.prepare(
          'UPDATE "User" SET authVersion=authVersion+1 WHERE id=?',
        ).run(owner);
      }
      return {
        created: data.created,
        accounts: data.rows.FinancialAccount.length,
        transactions: data.rows.Transaction.length,
        safety,
      };
    });
  } finally {
    key.key.fill(0);
  }
}
