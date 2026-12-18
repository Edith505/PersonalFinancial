import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const serverRoot = fileURLToPath(new URL("../", import.meta.url));

test("API des categories sur une base temporaire", async (t) => {
  // La copie du serveur conserve la resolution de ses dependances locales,
  // mais son chemin relatif de base pointe uniquement vers ce dossier.
  const temporaryRoot = await mkdtemp(
    path.join(serverRoot, ".categories-test-"),
  );
  let httpServer;
  let prisma;

  try {
    await cp(path.join(serverRoot, "dist"), path.join(temporaryRoot, "dist"), {
      recursive: true,
    });
    await mkdir(path.join(temporaryRoot, "prisma"));
    const database = new DatabaseSync(
      path.join(temporaryRoot, "prisma", "demo.db"),
    );
    try {
      database.exec("PRAGMA foreign_keys = ON;");
      const migrationRoot = path.join(serverRoot, "prisma", "migrations");
      const migrations = await readdir(migrationRoot, { withFileTypes: true });
      for (const name of migrations
        .filter((item) => item.isDirectory())
        .map((item) => item.name)
        .sort()) {
        database.exec(
          await readFile(
            path.join(migrationRoot, name, "migration.sql"),
            "utf8",
          ),
        );
      }
    } finally {
      database.close();
    }

    process.env.USERPROFILE = temporaryRoot;
    process.env.HOME = temporaryRoot;
    process.env.DATABASE_URL = "file:./prisma/demo.db";
    process.env.FRONTEND_ORIGIN = "http://127.0.0.1:5173";
    process.env.PORT = "3001";
    const moduleUrl = (name) =>
      pathToFileURL(path.join(temporaryRoot, "dist", name)).href;
    ({ prisma } = await import(moduleUrl("config/database.js")));
    const { app } = await import(moduleUrl("app.js"));
    const ownerId = `c${String(1).padStart(24, "0")}`;
    const otherId = "category-test-other-user";
    await prisma.user.create({
      data: { id: ownerId, displayName: "Test principal" },
    });
    httpServer = app.listen(0, "127.0.0.1");
    await once(httpServer, "listening");
    const baseUrl = `http://127.0.0.1:${httpServer.address().port}/api/categories`;
    const authUrl = new URL("./auth/", baseUrl);
    const { issueSetupCode } = await import(moduleUrl("services/owner.js"));
    const { withinLifetime, absoluteMs, idleMs } = await import(
      moduleUrl("routes/auth.js")
    );
    assert.equal(withinLifetime(0, absoluteMs), false);
    assert.equal(withinLifetime(0, absoluteMs - 1), true);
    let cookie = "";
    const fetch = (url, init = {}) =>
      globalThis.fetch(url, {
        ...init,
        headers: {
          Origin: process.env.FRONTEND_ORIGIN,
          Cookie: cookie,
          ...init.headers,
        },
      });
    const post = (endpoint, body, headers = {}) =>
      fetch(authUrl + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
      });
    const credentials = {
      email: "test@example.org",
      password: randomBytes(24).toString("hex"),
    };
    assert.equal((await globalThis.fetch(baseUrl)).status, 401);
    assert.equal(
      (await globalThis.fetch(authUrl + "logout", { method: "POST" })).status,
      403,
    );
    const setup = {
      ...credentials,
      displayName: "Test principal",
      code: await issueSetupCode(),
    };
    await prisma.ownerSetup.update({
      where: { id: 1 },
      data: { expiresAt: new Date(0) },
    });
    assert.equal((await post("register", setup)).status, 403);
    setup.code = await issueSetupCode();
    assert.equal(
      (await post("register", { ...setup, password: "court" })).status,
      400,
    );
    const registration = await post("register", setup);
    assert.equal(registration.status, 201);
    const header = registration.headers.get("set-cookie");
    assert.match(header, /HttpOnly/);
    assert.match(header, /SameSite=Strict/);
    cookie = header.split(";")[0];
    assert.equal((await post("register", setup)).status, 403);
    await assert.rejects(issueSetupCode);
    const owner = await prisma.user.findUniqueOrThrow({
      where: { id: ownerId },
    });
    assert.match(owner.passwordHash, /^\$argon2id\$/);
    const backups = new URL("../backups", authUrl).href;
    async function backupCall(path, body, status = 200) {
      const r = await fetch(backups + path, {
        method: "POST",
        headers: {
          "Content-Type": path
            ? "application/vnd.fintrack+json"
            : "application/json",
        },
        body: JSON.stringify(body),
      });
      const value = await r.json();
      assert.equal(r.status, status, JSON.stringify(value));
      return value;
    }
    const phrase = randomBytes(24).toString("hex");
    await t.test(
      "sauvegarde, vérification, refus et récupération atomique",
      async () => {
        const state = await (await fetch(backups)).json();
        assert.equal(path.dirname(state.folder), temporaryRoot);
        const file = (name) => readFile(path.join(state.folder, name), "utf8");
        await backupCall("", { op: "create", phrase: "court" }, 400);
        let scheduled;
        const original = globalThis.setInterval;
        const clock = t.mock.method(
          globalThis,
          "setInterval",
          (callback, delay, ...args) => {
            if (delay === 6 * 3600000) scheduled = callback;
            return original(callback, delay, ...args);
          },
        );
        const auto = await backupCall("", { op: "auto", phrase, hours: 6 });
        clock.mock.restore();
        assert.equal(auto.hours, 6);
        scheduled();
        const latest = await (await fetch(backups)).json();
        assert.notEqual(latest.last, auto.name);
        await backupCall("/verify", {
          phrase,
          archive: await file(latest.last),
        });
        assert.equal((await backupCall("", { op: "stop" })).hours, 0);
        const saved = await backupCall("", { op: "create", phrase });
        const archive = await file(saved.name);
        assert.notEqual(archive, await file(auto.name));
        assert.ok(!archive.includes(ownerId));
        await prisma.category.create({
          data: { userId: ownerId, name: "Temporaire", type: "EXPENSE" },
        });
        await backupCall("/verify", { phrase: phrase + "x", archive }, 400);
        await backupCall(
          "/verify",
          { phrase, archive: archive.slice(0, -6) + "abcdef" },
          400,
        );
        const { proof } = await backupCall("/verify", { phrase, archive });
        const input = {
          proof,
          archive,
          phrase,
          password: credentials.password,
          confirmation: "RESTAURER",
        };
        await backupCall("/restore", { ...input, confirmation: "non" }, 400);
        await backupCall("/restore", { ...input, password: "incorrect" }, 403);
        await backupCall(
          "/restore",
          { ...input, archive: await file(auto.name) },
          409,
        );
        assert.equal(await prisma.category.count(), 1);
        const competing = new DatabaseSync(
          path.join(temporaryRoot, "prisma", "demo.db"),
        );
        try {
          competing.exec(
            "BEGIN IMMEDIATE; UPDATE Category SET name='Non validé'",
          );
          const concurrent = await backupCall("", { op: "create", phrase });
          competing.exec("ROLLBACK");
          await backupCall("/verify", {
            phrase,
            archive: await file(concurrent.name),
          });
          competing.exec(
            "CREATE TRIGGER simulate_failure BEFORE UPDATE ON User BEGIN SELECT RAISE(ABORT, 'rollback'); END;",
          );
          await backupCall("/restore", input, 409);
          assert.equal(
            (await prisma.category.findFirstOrThrow()).name,
            "Temporaire",
          );
          competing.exec("DROP TRIGGER simulate_failure");
        } finally {
          competing.close();
        }
        const restored = await backupCall("/restore", input);
        assert.equal(await prisma.category.count(), 0);
        assert.equal((await fetch(backups)).status, 401);
        const loginResponse = await post("login", credentials);
        assert.equal(loginResponse.status, 200);
        cookie = loginResponse.headers.get("set-cookie").split(";")[0];
        await backupCall("/verify", {
          phrase,
          archive: await file(restored.safety),
        });
      },
    );
    await prisma.user.create({
      data: {
        id: otherId,
        displayName: "Autre utilisateur",
        email: "other@example.org",
        passwordHash: owner.passwordHash,
      },
    });
    await prisma.category.create({
      data: { userId: otherId, name: "Alimentation", type: "EXPENSE" },
    });

    async function request(suffix = "", body) {
      const response = await fetch(
        baseUrl + suffix,
        body === undefined
          ? {}
          : {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(body),
            },
      );
      return { status: response.status, body: await response.json() };
    }

    await t.test("isolation du proprietaire et liste vide", async () => {
      await backupCall("", { op: "create", phrase }, 409);
      const result = await request();
      assert.equal(result.status, 200);
      assert.deepEqual(result.body.items, []);
      assert.equal(result.body.pagination.total, 0);
    });

    await t.test("donnees invalides refusees sans ecriture", async () => {
      for (const body of [
        { name: "   ", type: "EXPENSE" },
        { name: "Test", type: "TRANSFER" },
        { name: "Test", type: "EXPENSE", userId: otherId },
      ]) {
        const result = await request("", body);
        assert.equal(result.status, 400);
        assert.equal(result.body.error.code, "INVALID_CATEGORY");
      }
      assert.equal(
        await prisma.category.count({ where: { userId: ownerId } }),
        0,
      );
      assert.equal(await prisma.auditLog.count(), 0);
    });

    await t.test("creation et audit avec proprietaire serveur", async () => {
      for (const input of [
        { name: " Alimentation ", type: "EXPENSE" },
        { name: "Transport", type: "EXPENSE" },
        { name: "Salaire", type: "INCOME" },
      ]) {
        const result = await request("", input);
        assert.equal(result.status, 201);
        assert.equal(result.body.item.name, input.name.trim());
        assert.equal(result.body.item.isActive, true);
        assert.equal("userId" in result.body.item, false);
        const saved = await prisma.category.findUnique({
          where: { id: result.body.item.id },
        });
        assert.equal(saved.userId, ownerId);
        assert.equal(
          await prisma.auditLog.count({
            where: {
              userId: ownerId,
              entityId: saved.id,
              action: "CREATE",
              entityType: "CATEGORY",
            },
          }),
          1,
        );
      }
    });

    await t.test("doublon refuse sans audit supplementaire", async () => {
      const result = await request("", {
        name: "Alimentation",
        type: "EXPENSE",
      });
      assert.equal(result.status, 409);
      assert.equal(result.body.error.code, "CATEGORY_ALREADY_EXISTS");
      assert.equal(
        await prisma.category.count({ where: { userId: ownerId } }),
        3,
      );
      assert.equal(
        await prisma.auditLog.count({ where: { userId: ownerId } }),
        3,
      );
    });

    await t.test(
      "filtrage et pagination sans fuite entre utilisateurs",
      async () => {
        const first = await request("?type=EXPENSE&pageSize=1&page=1");
        const second = await request("?type=EXPENSE&pageSize=1&page=2");
        for (const result of [first, second]) {
          assert.equal(result.status, 200);
          assert.equal(result.body.items.length, 1);
          assert.equal(result.body.items[0].type, "EXPENSE");
          assert.equal(result.body.pagination.total, 2);
          assert.equal(result.body.pagination.totalPages, 2);
        }
        assert.notEqual(first.body.items[0].id, second.body.items[0].id);
        const income = await request("?type=INCOME");
        assert.equal(income.body.pagination.total, 1);
        assert.equal(income.body.items[0].name, "Salaire");
      },
    );

    await t.test("parametres invalides refuses", async () => {
      for (const suffix of [
        "?userId=autre",
        "?type=TRANSFER",
        "?page=0",
        "?pageSize=500",
      ]) {
        const result = await request(suffix);
        assert.equal(result.status, 400);
        assert.equal(result.body.error.code, "INVALID_QUERY");
      }
    });
    const root = baseUrl.replace(/categories$/, "");
    async function call(
      route,
      body,
      status = 200,
      method = body ? "POST" : "GET",
    ) {
      const response = await fetch(root + route, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      assert.equal(response.status, status, route + " " + JSON.stringify(data));
      return data;
    }
    await t.test("origine, taille et confidentialité", async () => {
      assert.equal(
        (await fetch(baseUrl, { headers: { Origin: "https://example.org" } }))
          .status,
        403,
      );
      assert.equal(
        (await fetch(baseUrl)).headers.get("cache-control"),
        "no-store",
      );
      await call("categories", { name: "x".repeat(33000) }, 413);
    });

    const { id: financialProfileId } = await prisma.financialProfile.create({
      data: { userId: ownerId, name: "Test" },
    });
    const other = await prisma.financialProfile.create({
      data: { userId: otherId, name: "Privé" },
    });
    for (const code of ["CAD", "MGA"])
      await prisma.currency.create({
        data: { code, name: code, minorUnit: 2 },
      });
    const categoryId = (
      await prisma.category.findFirstOrThrow({
        where: { userId: ownerId, type: "EXPENSE" },
      })
    ).id;
    const date = new Date().toISOString(),
      day = date.slice(0, 10),
      month = day.slice(0, 7);
    async function account(type, openingBalanceMinor, currencyCode = "CAD") {
      return (
        await call(
          "accounts",
          {
            financialProfileId,
            name: type + currencyCode,
            type,
            openingBalanceMinor,
            currencyCode,
            openingBalanceDate: "2020-01-01T00:00:00.000Z",
          },
          201,
        )
      ).item.id;
    }
    const accountId = await account("CHECKING", "10000"),
      savings = await account("SAVINGS", "2000");
    await t.test(
      "couleur de carte enregistrée, modifiable et validée",
      async () => {
        const data = {
          linkedAccountId: accountId,
          nickname: "Quotidienne",
          cardholderName: "Test",
          brand: "VISA",
          type: "DEBIT",
          last4: "0042",
        };
        await call("cards", { ...data, visualTheme: "unknown" }, 400);
        const { item } = await call(
          "cards",
          { ...data, visualTheme: "emerald" },
          201,
        );
        assert.equal(item.visualTheme, "emerald");
        await call("cards/" + item.id, { visualTheme: "purple" }, 200, "PATCH");
        await call(
          "cards/" + item.id,
          { visualTheme: "unknown" },
          400,
          "PATCH",
        );
        assert.equal((await call("cards")).items[0].visualTheme, "purple");
        assert.equal(
          (await call("cards", { ...data, last4: "1234" }, 201)).item
            .visualTheme,
          "blue",
        );
      },
    );

    const credit = await account("CREDIT", "-500"),
      foreign = await account("CASH", "0", "MGA");
    const balance = async (id) =>
      (await call("accounts")).items.find((a) => a.id === id).balanceMinor;
    const report = async () =>
      (await call("reports?from=" + day + "&to=" + day + "&currencyCode=CAD"))
        .rows;
    const plan = (body, status) => call("planning", body, status);
    const forecast = (currency = "CAD") =>
      call("budgets/forecast?month=" + month + "&currencyCode=" + currency);
    await t.test("épargne réservée et isolation des profils", async () => {
      const goal = {
        op: "goal",
        type: "TRAVEL",
        targetAmountMinor: "5000",
        currencyCode: "CAD",
        name: "Voyage",
      };
      await plan({ ...goal, financialProfileId: other.id }, 409);
      await plan({ ...goal, financialProfileId });
      const id = (await call("planning")).goals[0].id;
      const op = {
        op: "reserve",
        id,
        accountId: savings,
        amount: "1500",
        release: false,
      };
      const prior = await forecast();
      await plan(op);
      assert.equal(
        BigInt((await forecast()).available),
        BigInt(prior.available) - 1500n,
      );
      await plan(op, 409);
      const update = {
        op: "editGoal",
        id,
        name: "Urgence",
        description: "Sécurité",
        targetDate: day,
        type: "EMERGENCY_FUND",
        targetAmountMinor: "7000",
      };
      await plan({ ...update, id: "missing" }, 409);
      await plan({ ...update, currencyCode: "MGA" }, 400);
      await plan(update);
      const state = await call("planning");
      assert.equal(state.goals[0].targetDate, day);
      assert.equal(state.goals[0].saved, "1500");
      assert.equal(
        state.accounts.find((a) => a.id === savings).emergency,
        "1500",
      );
      assert.deepEqual(await forecast(), {
        ...prior,
        reserved: "1500",
        available: String(BigInt(prior.available) - 1500n),
      });
      await plan({ ...update, targetDate: null });
      assert.equal((await call("planning")).goals[0].targetDate, null);
      await plan({ ...op, release: true });
      assert.deepEqual(await forecast(), prior);
      assert.equal((await call("planning")).goals[0].saved, "0");
      assert.equal(await balance(savings), "2000");
    });
    await t.test(
      "historique paginé sans dépense ni mouvement de solde",
      async () => {
        const id = (await call("planning")).goals[0].id;
        const route = "planning/contributions?goalId=" + id;
        for (let i = 0; i < 10; i++)
          for (const release of [false, true])
            await plan({
              op: "reserve",
              id,
              accountId: savings,
              amount: "1",
              release,
            });
        const rows = [];
        for (const page of [1, 2, 3])
          rows.push(...(await call(route + "&page=" + page)).items);
        assert.equal(new Set(rows.map((c) => c.id)).size, 22);
        assert.equal(rows[0].amountMinor, "-1");
        assert.equal(
          (await call("planning/contributions?goalId=missing")).total,
          0,
        );
        assert.equal(await balance(savings), "2000");
        assert.deepEqual(await report(), []);
      },
    );
    await t.test("virement, change, frais et annulation atomique", async () => {
      const body = {
        sourceAccountId: accountId,
        destinationAccountId: foreign,
        amountMinor: "100",
        transferDate: date,
      };
      await call("transfers", body, 400);
      const rounded = (
        await call(
          "transfers",
          { ...body, amountMinor: "3", destinationAmountMinor: "2" },
          201,
        )
      ).item;
      assert.equal(rounded.exchangeRate, "0.666666666666666667");
      assert.equal(rounded.sourceAmountMinor, "3");
      assert.equal(rounded.destinationAmountMinor, "2");
      await call("transfers/" + rounded.id + "/cancel", {}, 200, "PATCH");
      const { item } = await call(
        "transfers",
        {
          ...body,
          destinationAmountMinor: "320000",
          feeMinor: "5",
          feeCategoryId: categoryId,
        },
        201,
      );
      assert.equal(await balance(accountId), "9895");
      assert.equal(await balance(foreign), "320000");
      assert.deepEqual(
        (await report()).map((r) => r.amountMinor),
        ["5"],
      );
      await call("transfers/" + item.id + "/cancel", {}, 200, "PATCH");
      assert.equal(await balance(accountId), "10000");
      assert.equal(await balance(foreign), "0");
      assert.deepEqual(await report(), []);
    });
    await t.test(
      "remboursement sans revenu ni dépense supplémentaire",
      async () => {
        await plan({
          op: "debt",
          name: "Carte",
          accountId: credit,
          original: "500",
        });
        const id = (await call("planning")).debts[0].id;
        await plan({ op: "pay", id, accountId, amount: "501" }, 409);
        const prior = await forecast();
        await plan({ op: "pay", id, accountId, amount: "300" });
        assert.equal((await forecast()).available, prior.available);
        assert.equal((await forecast()).obligations, "-200");
        await plan({ op: "debtDue", id, due: day });
        const debt = (await call("planning")).debts[0];
        assert.equal(debt.nextDueDate, day);
        assert.equal(debt.paid, "300");
        await plan({ op: "debtDue", id, due: null });
        assert.equal(await balance(credit), "-200");
        assert.equal(await balance(accountId), "9700");
        assert.deepEqual(await report(), []);
      },
    );
    await t.test(
      "budget, opération en attente, comptabilisation et annulation",
      async () => {
        const data = {
          accountId,
          financialProfileId,
          categoryId,
          type: "EXPENSE",
          description: "Transport",
          transactionDate: date,
          amountMinor: "250",
        };
        const { item } = await call(
          "transactions",
          { ...data, amountMinor: "100", status: "PENDING" },
          201,
        );
        assert.equal(item.postedAt, null);
        assert.equal((await forecast()).expenses, "100");
        assert.deepEqual(await report(), []);
        assert.equal(await balance(accountId), "9700");
        await call(
          "budgets",
          {
            name: "Mensuel",
            month,
            currencyCode: "CAD",
            items: [{ categoryId, amountMinor: "400" }],
          },
          201,
        );
        const route = "transactions/" + item.id;
        await call(route, { ...data, status: "POSTED" }, 200, "PUT");
        await call(route, { ...data, status: "PENDING" }, 409, "PUT");
        await call(route, { ...data, accountId: savings }, 409, "PUT");
        assert.equal(await balance(accountId), "9450");
        assert.equal((await forecast()).expenses, "0");
        const selected = await call("transactions?accountId=" + accountId);
        assert.equal(selected.balance.balanceMinor, "9450");
        assert.equal(
          (await call("budgets?month=" + month)).items[0].totals.remainingMinor,
          "150",
        );
        assert.equal((await report()).length, 1);
        await call("transactions/" + item.id + "/cancel", {}, 200, "PATCH");
        assert.equal(await balance(accountId), "9700");
        assert.deepEqual(await report(), []);
      },
    );
    await t.test(
      "échéance unique, double confirmation refusée et mois courts",
      async () => {
        const { advance } = await import(moduleUrl("routes/planning.js"));
        assert.equal(
          advance("2024-01-31", "2024-01-31", "MONTHLY"),
          "2024-02-29",
        );
        assert.equal(
          advance("2024-01-31", "2024-02-29", "MONTHLY"),
          "2024-03-31",
        );
        await plan({
          op: "schedule",
          accountId,
          categoryId,
          financialProfileId,
          description: "Abonnement",
          amountMinor: "50",
          startDate: day,
          frequency: "ONCE",
        });
        const id = (await call("planning")).schedules[0].id;
        const op = { op: "occurrence", id, due: day, action: "POSTED" };
        await plan(op);
        await plan(op, 409);
        assert.equal((await report()).length, 1);
        await call("dashboard?currencyCode=CAD&accountId=" + accountId);
      },
    );
    await t.test(
      "sous-catégories, revenus récurrents et historique privé",
      async () => {
        const income = (
          await call(
            "categories",
            { name: "Rémunération", type: "INCOME" },
            201,
          )
        ).item;
        const endpoint = "categories/" + income.id + "/subcategories";
        const sub = (await call(endpoint, { name: "Prime" }, 201)).item;
        await call(endpoint, { name: "Prime" }, 409);
        await call(endpoint, { name: "Autre", userId: otherId }, 400);
        const input = {
          accountId,
          financialProfileId,
          categoryId: income.id,
          subCategoryId: sub.id,
          type: "INCOME",
          description: "Revenu test",
          transactionDate: date,
          amountMinor: "999999999999",
        };
        const before = await balance(accountId);
        await call(
          "transactions",
          { ...input, categoryId, type: "EXPENSE" },
          409,
        );
        await call(
          "transactions",
          { ...input, amountMinor: "1000000000000" },
          400,
        );
        const large = (await call("transactions", input, 201)).item;
        assert.equal(
          BigInt(await balance(accountId)),
          BigInt(before) + 999999999999n,
        );
        assert.equal(large.subCategory.name, "Prime");
        await call("transactions/" + large.id + "/cancel", {}, 200, "PATCH");
        assert.equal(await balance(accountId), before);
        const schedule = {
          op: "schedule",
          accountId,
          financialProfileId,
          categoryId: income.id,
          subCategoryId: sub.id,
          description: "Prime annuelle",
          startDate: day,
          frequency: "YEARLY",
          amountMinor: "101",
        };
        await plan({ ...schedule, categoryId }, 409);
        await plan(schedule);
        assert.equal(await balance(accountId), before);
        const series = (await call("planning")).schedules.find(
          (s) => s.description === schedule.description,
        );
        const op = {
          op: "occurrence",
          id: series.id,
          due: day,
          action: "POSTED",
        };
        await plan(op);
        await plan(op, 409);
        assert.equal(BigInt(await balance(accountId)), BigInt(before) + 101n);
        const next = (await call("planning")).schedules.find(
          (s) => s.id === series.id,
        );
        await plan({ ...op, due: next.nextDueDate }, 409);
        await plan({ ...op, due: next.nextDueDate, action: "SKIPPED" });
        const later = (await call("planning")).schedules.find(
          (s) => s.id === series.id,
        );
        await plan({ ...op, due: later.nextDueDate, action: "CANCELLED" });
        assert.equal(BigInt(await balance(accountId)), BigInt(before) + 101n);
        const history = await call("planning/history");
        const events = history.items.filter(
          (h) => h.scheduledTransaction.description === schedule.description,
        );
        assert.deepEqual(events.map((h) => h.status).sort(), [
          "CANCELLED",
          "POSTED",
          "SKIPPED",
        ]);
        const results = await call(
          "transactions?status=POSTED&subCategoryId=" + sub.id,
        );
        assert.equal(results.items.length, 1);
        assert.equal(
          results.items[0].id,
          events.find((h) => h.status === "POSTED").transactionId,
        );
        await call(
          endpoint + "/" + sub.id,
          { name: "Prime", isActive: false },
          200,
          "PATCH",
        );
        await call("transactions", input, 409);
        assert.equal(
          (await call("transactions?search=Prime")).pagination.total,
          2,
        );
      },
    );
    await t.test(
      "cycle de crédit, fins de mois et changement d’année",
      async () => {
        const { nextCycleDay } = await import(moduleUrl("routes/planning.js"));
        assert.equal(nextCycleDay(null, new Date()), null);
        assert.equal(
          nextCycleDay(31, new Date("2028-02-29T21:00Z")),
          "2028-02-29",
        );
        assert.equal(nextCycleDay(30, new Date("2027-01-31")), "2027-02-28");
        assert.equal(nextCycleDay(5, new Date("2026-12-06")), "2027-01-05");
      },
    );
    await t.test(
      "achat et règlement de carte sans seconde dépense",
      async () => {
        const card = {
          linkedAccountId: credit,
          nickname: "Test crédit",
          cardholderName: "Test",
          type: "CREDIT",
          brand: "VISA",
          last4: "0033",
        };
        await call("cards", { ...card, linkedAccountId: accountId }, 409);
        await call("cards", { ...card, type: "DEBIT" }, 409);
        await call("cards", { ...card, type: "PREPAID" }, 409);
        await call(
          "cards",
          { ...card, type: "PREPAID", linkedAccountId: savings },
          201,
        );
        const { item } = await call("cards", card, 201);
        const initial = BigInt(await balance(credit));
        const count = (await report()).length;
        await call(
          "transactions",
          {
            accountId: credit,
            financialProfileId,
            categoryId,
            type: "EXPENSE",
            description: "Achat carte",
            transactionDate: date,
            amountMinor: "125",
            paymentCardId: item.id,
            status: "POSTED",
          },
          201,
        );
        assert.equal((await report()).length, count + 1);
        assert.equal(BigInt(await balance(credit)), initial - 125n);
        const payment = {
          op: "repayCard",
          id: item.id,
          accountId,
          amount: "125",
        };
        await plan({ ...payment, amount: "9999999" }, 409);
        await plan({ ...payment, accountId: foreign }, 409);
        await plan({ ...payment, id: "introuvable" }, 409);
        await plan(payment);
        assert.equal(BigInt(await balance(credit)), initial);
        assert.equal((await report()).length, count + 1);
        assert.equal(
          (await call("transactions?paymentCardId=" + item.id)).pagination
            .total,
          1,
        );
        assert.equal((await call("planning")).debts[0].paid, "425");
        const history = await call("transfers?accountId=" + credit);
        assert.ok(
          history.items.some(
            (t) =>
              t.destinationAccount.id === credit &&
              t.destinationAmountMinor === "125",
          ),
        );
      },
    );
    await t.test("tri stable des transactions avant pagination", async () => {
      await call("transactions?sort=unknown", undefined, 400);
      for (const sort of [
        "highest",
        "lowest",
        "oldest",
        "recent",
        "description",
      ]) {
        const query = "transactions?sort=" + sort;
        const { items } = await call(query + "&pageSize=100");
        assert.ok(items.length > 1);
        for (let i = 1; i < items.length; i++) {
          const a = items[i - 1],
            b = items[i];
          if (sort === "highest" || sort === "lowest") {
            assert.ok(a.currencyCode <= b.currencyCode);
            if (a.currencyCode === b.currencyCode) {
              const diff = BigInt(a.amountMinor) - BigInt(b.amountMinor);
              assert.ok(sort === "highest" ? diff >= 0n : diff <= 0n);
            }
          } else if (sort === "description")
            assert.ok(a.description <= b.description);
          else
            assert.ok(
              sort === "oldest"
                ? a.transactionDate <= b.transactionDate
                : a.transactionDate >= b.transactionDate,
            );
        }
        assert.equal(
          (await call(query + "&pageSize=1&page=2")).items[0].id,
          items[1].id,
        );
      }
    });
    await t.test("comparaison mensuelle et prévision par devise", async () => {
      const start = new Date(month + "-01");
      start.setUTCMonth(start.getUTCMonth() - 1);
      const input = {
        accountId,
        financialProfileId,
        categoryId,
        type: "EXPENSE",
        description: "Comparaison",
        amountMinor: "725",
        status: "POSTED",
        transactionDate: start.toISOString(),
      };
      await call("transactions", input, 201);
      const budget = (await call("budgets?month=" + month)).items[0];
      assert.equal(budget.items[0].previousSpentMinor, "725");
      assert.equal(budget.totals.previousCoveredSpentMinor, "725");
      const before = await forecast();
      await prisma.scheduledTransaction.create({
        data: {
          userId: ownerId,
          financialProfileId,
          accountId,
          categoryId,
          type: "EXPENSE",
          description: "Test",
          currencyCode: "CAD",
          amountMinor: 120n,
          startDate: start.toISOString().slice(0, 10),
          nextDueDate: start.toISOString().slice(0, 10),
          frequency: "MONTHLY",
          timeZone: "UTC",
        },
      });
      const transfer = {
        userId: ownerId,
        sourceAccountId: accountId,
        sourceCurrencyCode: "CAD",
        sourceAmountMinor: 50n,
        destinationAccountId: savings,
        destinationCurrencyCode: "CAD",
        destinationAmountMinor: 50n,
        exchangeRate: "1",
        transferDate: new Date(date),
      };
      await prisma.transfer.create({ data: transfer });
      assert.equal(
        BigInt((await forecast()).available),
        BigInt(before.available) - 240n,
      );
      const mga = await prisma.financialAccount.findFirstOrThrow({
        where: { userId: ownerId, currencyCode: "MGA" },
      });
      await prisma.transfer.create({
        data: {
          ...transfer,
          destinationAccountId: mga.id,
          destinationCurrencyCode: "MGA",
          destinationAmountMinor: 500n,
          exchangeRate: "10",
        },
      });
      assert.equal((await forecast("MGA")).netTransfers, "500");
      assert.equal((await forecast()).netTransfers, "-50");
      assert.equal(
        (
          await call(
            "budgets/forecast?month=" +
              month +
              "&currencyCode=CAD&financialProfileId=" +
              other.id,
          )
        ).accountCount,
        0,
      );
    });
    await t.test(
      "projets : dépenses uniques, statuts, historique et répartition",
      async () => {
        const project = {
          op: "project",
          name: "Voyage",
          currencyCode: "CAD",
          startDate: day,
          financialProfileId,
        };
        await plan({ ...project, status: "INVALID" }, 400);
        await plan({ ...project, status: "PLANNED", budgetAmountMinor: "500" });
        const read = async () =>
          (await call("planning")).projects.find((p) => p.name === "Voyage");
        const { id, status } = await read();
        assert.equal(status, "PLANNED");
        const input = {
          projectId: id,
          accountId,
          categoryId,
          financialProfileId,
          type: "EXPENSE",
          transactionDate: date,
          description: "Projet D5",
          amountMinor: "320",
          status: "POSTED",
        };
        await call("transactions", input, 409);
        await plan({ op: "phase", id, status: "ACTIVE" });
        const otherCategory = (
          await call("categories", { name: "Loisirs D5", type: "EXPENSE" }, 201)
        ).item.id;
        const before = (await call("transactions")).pagination.total;
        const first = (await call("transactions", input, 201)).item;
        await call(
          "transactions",
          { ...input, categoryId: otherCategory, amountMinor: "200" },
          201,
        );
        await call("transactions", { ...input, status: "PENDING" }, 201);
        const global = await call("transactions?pageSize=100");
        assert.equal(global.pagination.total, before + 3);
        assert.equal(global.items.filter((t) => t.id === first.id).length, 1);
        const history = await call("transactions?projectId=" + id);
        assert.equal(history.pagination.total, 3);
        assert.ok(history.items.some((t) => t.id === first.id));
        const p = await read();
        assert.equal(p.spent, "520");
        assert.deepEqual(
          p.breakdown.map((c) => [c.categoryId, c.amountMinor]),
          [
            [categoryId, "320"],
            [otherCategory, "200"],
          ],
        );
        await call("transactions/" + first.id + "/cancel", {}, 200, "PATCH");
        await plan({ op: "phase", id, status: "ARCHIVED" });
        assert.equal((await read()).spent, "200");
        await plan({ ...project, name: "Libre" });
        const free = (await call("planning")).projects.find(
          (p) => p.name === "Libre",
        );
        assert.equal(free.budgetAmountMinor, null);
        assert.equal(free.status, "ACTIVE");
        assert.deepEqual(free.breakdown, []);
      },
    );
    await t.test(
      "rapports filtrés, réserves et périmètre propriétaire",
      async () => {
        const url =
          "reports?from=" + day + "&to=" + day + "&currencyCode=CAD&kind=";
        const lines = async (kind) => (await call(url + kind)).summary.lines;
        assert.equal(
          (await lines("accounts&accountId=" + savings))[0].amounts[2],
          await balance(savings),
        );
        assert.equal((await lines("savings"))[0].amounts[2], "0");
        assert.deepEqual(
          (await lines("projects")).find((r) => r.labels[0] === "Voyage")
            .amounts,
          ["500", "200", "200", "300"],
        );
        assert.equal((await lines("debts"))[0].amounts[0], "500");
        assert.equal(
          (await lines("budgets&categoryId=" + categoryId))[0].amounts[0],
          "400",
        );
        assert.deepEqual(
          await lines("accounts&financialProfileId=" + other.id),
          [],
        );
        assert.ok((await call(url + "cards")).rows.every((t) => t.paymentCard));
        await call(url + "accounts&userId=" + otherId, undefined, 400);
        await call(url + "debts&categoryId=" + categoryId, undefined, 409);
      },
    );
    await t.test("isolation, rotation, révocation et déconnexion", async () => {
      const other = await post(
        "login",
        { ...credentials, email: "other@example.org" },
        { Cookie: "" },
      );
      const second = other.headers.get("set-cookie").split(";")[0];
      const privateHistory = await fetch(root + "planning/history", {
        headers: { Cookie: second },
      });
      assert.equal(privateHistory.status, 200);
      assert.equal((await privateHistory.json()).total, 0);
      const otherCategory = await postSubCategory();
      async function postSubCategory() {
        return fetch(baseUrl + "/" + categoryId + "/subcategories", {
          method: "POST",
          headers: { Cookie: second, "Content-Type": "application/json" },
          body: JSON.stringify({ name: "Refus" }),
        });
      }
      assert.equal(otherCategory.status, 404);
      const list = await (
        await fetch(baseUrl, { headers: { Cookie: second } })
      ).json();
      assert.equal(list.items.length, 1);
      assert.equal(list.items[0].name, "Alimentation");
      const foreign = await fetch(
        root + "transactions?balanceAccountId=" + accountId,
        { headers: { Cookie: second } },
      );
      assert.equal((await foreign.json()).balance, null);
      const denied = await fetch(root + "accounts/" + accountId, {
        method: "PATCH",
        headers: { Cookie: second, "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Refus attendu" }),
      });
      assert.equal(denied.status, 404);
      const concurrent = await post("login", credentials, { Cookie: "" });
      const old = concurrent.headers.get("set-cookie").split(";")[0];
      const login = await post("login", credentials);
      const rotated = login.headers.get("set-cookie").split(";")[0];
      assert.notEqual(rotated, cookie);
      assert.equal((await fetch(baseUrl)).status, 401);
      cookie = rotated;
      const password = randomBytes(20).toString("hex");
      assert.equal(
        (await post("password", { current: "invalid", password })).status,
        400,
      );
      assert.equal(
        (await post("password", { current: credentials.password, password }))
          .status,
        200,
      );
      assert.equal(
        (await fetch(baseUrl, { headers: { Cookie: old } })).status,
        401,
      );
      assert.equal((await fetch(baseUrl)).status, 401);
      assert.equal((await post("login", credentials)).status, 401);
      cookie = (await post("login", { ...credentials, password })).headers
        .get("set-cookie")
        .split(";")[0];
      assert.equal((await post("logout", {})).status, 200);
      assert.equal((await fetch(baseUrl)).status, 401);
      assert.equal(
        (await fetch(baseUrl, { headers: { Cookie: second } })).status,
        200,
      );
      for (let i = 0; i < 9; i++) await post("login", {});
      assert.equal((await post("login", {})).status, 429);
      const now = Date.now();
      const clock = t.mock.method(Date, "now", () => now + idleMs + 1000);
      try {
        assert.equal(
          (await fetch(baseUrl, { headers: { Cookie: second } })).status,
          401,
        );
      } finally {
        clock.mock.restore();
      }
    });
  } finally {
    if (httpServer)
      await new Promise((resolve, reject) =>
        httpServer.close((error) => (error ? reject(error) : resolve())),
      );
    if (prisma) await prisma.$disconnect();
    // Verification du chemin avant suppression recursive de la copie de test.
    if (
      path.dirname(temporaryRoot) !== path.resolve(serverRoot) ||
      !path.basename(temporaryRoot).startsWith(".categories-test-")
    ) {
      throw new Error("Chemin temporaire inattendu : nettoyage annule.");
    }
    await rm(temporaryRoot, { recursive: true, force: true });
  }
});
