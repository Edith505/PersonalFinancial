import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

test("préparation du propriétaire et séparation du seed", async (t) => {
  const dir = await mkdtemp(path.join(root, ".categories-test-owner-"));
  const prisma = path.join(dir, "prisma");
  const run = (script, mode) => execFileSync(process.execPath,
    ["--import", "tsx", "prisma/" + script + ".ts"], {
      cwd: dir, encoding: "utf8", stdio: "pipe",
      env: { ...process.env, DATABASE_URL: "file:./prisma/" + mode + ".db" },
    });
  try {
    await mkdir(prisma);
    for (const name of ["check-owner", "seed", "personal"]) {
      await cp(path.join(root, "prisma", name + ".ts"), path.join(prisma, name + ".ts"));
    }
    await cp(path.join(root, "dist"), path.join(dir, "src"), { recursive: true });
    const migrations = path.join(root, "prisma", "migrations");
    const sql = [];
    for (const folder of (await readdir(migrations)).sort()) {
      if (/^\d+_/.test(folder)) sql.push(await readFile(path.join(migrations, folder, "migration.sql"), "utf8"));
    }
    for (const mode of ["demo", "personal"]) {
      const db = new DatabaseSync(path.join(prisma, mode + ".db"));
      try {
        for (const migration of sql) db.exec(migration);
      } finally {
        db.close();
      }
    }
    await t.test("lecture seule et refus du seed sur la base personnelle", () => {
      assert.match(run("check-owner", "personal"), /sans utilisateur/);
      run("personal", "personal");
      assert.match(run("check-owner", "personal"), /local unique/);
      assert.throws(() => run("seed", "personal"), /Seed refusé/);
    });
    await t.test("la démo vierge est initialisée une seule fois", async () => {
      const file = path.join(prisma, "demo.db");
      const empty = path.join(prisma, "empty.db");
      await cp(file, empty);
      run("seed", "demo");
      assert.match(run("seed", "demo"), /Aucune donnée/);
      const db = new DatabaseSync(file, { readOnly: true });
      try {
        assert.equal(db.prepare("SELECT count(*) n FROM FinancialAccount").get().n, 4);
        assert.equal(db.prepare("SELECT count(*) n FROM PaymentCard").get().n, 1);
      } finally {
        db.close();
      }
      await cp(empty, file);
    });
    await t.test("aucun ajout fictif dans un ancien espace local", () => {
      const db = new DatabaseSync(path.join(prisma, "demo.db"));
      try {
        const owner = "c000000000000000000000001";
        db.prepare('INSERT INTO User(id,displayName,updatedAt) VALUES(?,?,?)').run(owner, "Local", new Date().toISOString());
        assert.match(run("check-owner", "demo"), /démonstration/);
        assert.match(run("seed", "demo"), /Aucune donnée/);
        assert.equal(db.prepare("SELECT count(*) n FROM FinancialAccount").get().n, 0);
        assert.equal(db.prepare("SELECT count(*) n FROM PaymentCard").get().n, 0);
        db.prepare('INSERT INTO User(id,displayName,updatedAt) VALUES(?,?,?)').run("other", "Test", new Date().toISOString());
        assert.throws(() => run("check-owner", "demo"), /ambigu/);
      } finally {
        db.close();
      }
    });
  } finally {
    if (path.dirname(dir) === path.resolve(root) && path.basename(dir).startsWith(".categories-test-owner-")) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});
