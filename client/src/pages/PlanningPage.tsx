import { goalTypes } from "@/features/goals/goal-types";
import {
  GoalEditor,
  GoalHistory,
  Progress,
} from "@/features/goals/GoalTools";
import { SubCategoryField } from "@/features/transactions/SubCategoryField";
import { ScheduleHistory } from "@/features/schedules/ScheduleHistory";
import { notify } from "@/lib/notify";
import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { useState } from "react";
import { Link } from "react-router";
import { Action, api, box, useData } from "@/lib/api";
import { formatMoney } from "@/lib/format-money";
import { parseMoney } from "@/lib/parse-money";
import type {
  TransactionOptions,
  TransactionsResponse,
} from "@/features/transactions/transactions-api";
type Account = {
  id: string;
  name: string;
  type: string;
  code: string;
  unit: number;
  active: boolean;
  profile: string;
  profileId: string;
  balance: string;
  reserved: string;
  emergency: string;
  limit: string | null;
  due: number | null;
  closing: number | null;
  nextPayment: string | null;
  nextClosing: string | null;
};
type Base = {
  id: string;
  name: string;
  description: string | null;
  currencyCode: string;
  financialProfileId: string | null;
};
export type Plan = {
  asOf: string;
  accounts: Account[];
  projects: (Base & {
    startDate: string;
    endDate: string | null;
    status: string;
    spent: string;
    budgetAmountMinor: string | null;
  })[];
  goals: (Base & {
    saved: string;
    targetAmountMinor: string;
    targetDate: string | null;
    type: string;
    reservedAccounts: string[];
  })[];
  debts: (Base & {
    linkedAccountId: string;
    originalAmountMinor: string;
    paid: string;
    nextDueDate: string | null;
    annualInterestRate: string | null;
    minimumPaymentMinor: string | null;
  })[];
  schedules: {
    category: { name: string };
    subCategory: { name: string } | null;
    id: string;
    description: string;
    accountId: string;
    account: { name: string };
    financialProfileId: string;
    paymentCardId: string | null;
    paymentCard: { nickname: string; last4: string } | null;
    nextDueDate: string;
    amountMinor: string;
    currencyCode: string;
    type: string;
    frequency: string;
  }[];
};
const titles: Record<string, string> = {
  "/projects": "Projets",
  "/goals": "Objectifs",
  "/debts": "Dettes",
  "/schedule": "Échéances",
  "/savings": "Épargne",
};
const phases = {
  ACTIVE: "En cours",
  PAUSED: "En pause",
  PLANNED: "Prévu",
  COMPLETED: "Terminé",
  ARCHIVED: "Archivé",
};
const options = (items: Record<string, string>) =>
  Object.entries(items).map(([key, label]) => (
    <option key={key} value={key}>
      {label}
    </option>
  ));
const frequencies: Record<string, string> = {
  ONCE: "Une fois",
  WEEKLY: "Chaque semaine",
  BIWEEKLY: "Toutes les deux semaines",
  MONTHLY: "Chaque mois",
  QUARTERLY: "Chaque trimestre",
  YEARLY: "Chaque année",
};
function History({ id }: { id: string }) {
  const [page, set] = useState(1);
  const { data, loading } = useData<TransactionsResponse>(
    "transactions?projectId=" + encodeURIComponent(id) + "&page=" + page,
  );
  if (!data) return loading;
  return (
    <div>
      {data.items.map((t) => (
        <p key={t.id}>
          {t.transactionDate.slice(0, 10)} · {t.category?.name} ·{" "}
          {t.description} ·{" "}
          {formatMoney(t.amountMinor, t.minorUnit, t.currencyCode)}{" "}
          {t.status === "CANCELLED" && "(annulée)"}
        </p>
      ))}
      <button disabled={page === 1} onClick={() => set(page - 1)}>
        Précédent
      </button>{" "}
      · {page} ·{" "}
      <button
        disabled={page >= data.pagination.totalPages}
        onClick={() => set(page + 1)}
      >
        Suivant
      </button>
    </div>
  );
}
export function PlanningPage({ path }: { path: string }) {
  const plan = useData<Plan>("planning"),
    opt = useData<TransactionOptions>("transactions/options"),
    settings = useData<{
      currencies: { code: string; minorUnit: number }[];
      setting: {
        defaultCurrencyCode: string;
        defaultFinancialProfileId: string | null;
      } | null;
    }>("settings");
  const [selectedCategory, chooseCategory] = useState("");
  const [account, pick] = useState("");
  if (!plan.data) return plan.loading;
  if (!opt.data) return opt.loading;
  if (!settings.data) return settings.loading;
  const { accounts, projects, debts, schedules, goals } = plan.data;
  const { profiles, categories } = opt.data;
  const scheduleCategory =
    categories.find((c) => c.id === selectedCategory) ?? categories[0];
  const { currencies, setting } = settings.data;
  const unit = (c: string) =>
    currencies.find((x) => x.code === c)?.minorUnit ??
    accounts.find((a) => a.code === c)?.unit ??
    2;
  const fmt = (n: string | bigint, c: string) =>
    formatMoney(String(n), unit(c), c);
  const done = () => {
    notify("Modification enregistrée.");
    plan.reload();
  };
  const send = (body: unknown) => api("planning", body);
  const project = path === "/projects",
    goal = path === "/goals",
    debt = path === "/debts",
    schedule = path === "/schedule";
  const today = plan.data.asOf.slice(0, 10);
  const choices = (list: Account[]) =>
    list.map((a) => (
      <option key={a.id} value={a.id}>
        {a.name} · {a.code} · {a.profile}
      </option>
    ));
  const savings = accounts.filter((a) => a.type === "SAVINGS");
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-3 text-3xl font-semibold">
          <ModuleIcon path={path} className="size-7 print:hidden" />
          {titles[path]}
        </h1>
        <button
          type="button"
          className="rounded-lg border bg-card px-4 py-2"
          onClick={() => window.print()}
        >
          Imprimer / PDF
        </button>
      </div>
      <p className="hidden print:block">
        Situation au {new Date(plan.data.asOf).toLocaleString("fr-CA")}
      </p>

      {path !== "/savings" && (
        <details className={box}>
          <summary className="cursor-pointer font-semibold">
            Ajouter{" "}
            {project
              ? "un projet"
              : goal
                ? "un objectif"
                : debt
                  ? "une dette"
                  : "une échéance"}
          </summary>
          <Action
            label="Créer"
            done={done}
            save={(v) => {
              const code =
                accounts.find((a) => a.id === v.account)?.code ?? v.code;
              const amount = (s: string) => parseMoney(s, unit(code));
              const common = {
                name: v.name,
                description: v.description,
                currencyCode: code,
                financialProfileId: v.profile || undefined,
              };
              if (project)
                return send({
                  ...common,
                  op: "project",
                  startDate: v.start,
                  endDate: v.end || undefined,
                  budgetAmountMinor: v.amount ? amount(v.amount) : undefined,
                });
              if (goal)
                return send({
                  ...common,
                  op: "goal",
                  targetAmountMinor: amount(v.amount),
                  type: v.type,
                  targetDate: v.end || undefined,
                });
              if (debt)
                return send({
                  op: "debt",
                  name: v.name,
                  accountId: v.account,
                  original: amount(v.amount),
                  rate: v.rate.replace(",", ".") || undefined,
                  minimum: v.minimum ? amount(v.minimum) : undefined,
                  due: v.end || undefined,
                });
              return send({
                op: "schedule",
                description: v.name,
                accountId: v.account,
                financialProfileId: v.profile,
                categoryId: v.category,
                subCategoryId: v.subCategory || undefined,
                paymentCardId: v.card || undefined,
                startDate: v.start,
                endDate: v.end || undefined,
                frequency: v.frequency,
                amountMinor: amount(v.amount),
              });
            }}
          >
            <label>
              Nom
              <input required name="name" maxLength={100} />
            </label>
            {(goal || project) && (
              <>
                <label>
                  Description
                  <textarea name="description" maxLength={1000} />
                </label>
                <label>
                  Devise
                  <select
                    name="code"
                    defaultValue={setting?.defaultCurrencyCode}
                  >
                    {currencies.map((c) => (
                      <option key={c.code}>{c.code}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {!debt && (
              <label>
                Profil
                <select
                  name="profile"
                  required={schedule}
                  defaultValue={setting?.defaultFinancialProfileId ?? ""}
                >
                  <option value="">
                    {schedule ? "Choisir" : "Tous les profils"}
                  </option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {(debt || schedule) && (
              <label>
                Compte
                <select
                  name="account"
                  required
                  value={account}
                  onChange={(e) => pick(e.target.value)}
                >
                  <option value="">Choisir</option>
                  {choices(
                    accounts.filter(
                      (a) =>
                        a.active &&
                        (!debt || ["CREDIT", "LIABILITY"].includes(a.type)),
                    ),
                  )}
                </select>
              </label>
            )}
            {debt && (
              <>
                <p>
                  Le solde dû provient du compte de crédit ou de passif. Le
                  montant initial sert de référence et ne crée aucune écriture.
                </p>
                <label>
                  Taux annuel (%)
                  <input name="rate" inputMode="decimal" />
                </label>
                <label>
                  Paiement minimum
                  <input name="minimum" inputMode="decimal" />
                </label>
              </>
            )}
            {goal && (
              <label>
                Type
                <select name="type">{options(goalTypes)}</select>
              </label>
            )}
            {schedule && (
              <>
                <label>
                  Catégorie
                  <select
                    required
                    name="category"
                    value={scheduleCategory?.id ?? ""}
                    onChange={(e) => chooseCategory(e.target.value)}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.type === "INCOME" ? "Revenu" : "Dépense"} · {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <SubCategoryField category={scheduleCategory} />
                {scheduleCategory?.type === "EXPENSE" && (
                  <label>
                    Carte pour une dépense
                    <select key={account} name="card">
                      <option value="">Aucune</option>
                      {opt.data.accounts
                        .find((a) => a.id === account)
                        ?.paymentCards.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nickname} · {c.last4}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                <label>
                  Fréquence
                  <select name="frequency">{options(frequencies)}</select>
                </label>
              </>
            )}
            <label>
              {project
                ? "Budget facultatif"
                : debt
                  ? "Montant initial"
                  : "Montant"}
              <input name="amount" required={!project} inputMode="decimal" />
            </label>
            {(schedule || project) && (
              <label>
                Début (UTC)
                <input name="start" type="date" required defaultValue={today} />
              </label>
            )}
            <label>
              {debt
                ? "Prochaine échéance"
                : goal
                  ? "Date cible"
                  : "Fin facultative"}
              <input name="end" type="date" />
            </label>
          </Action>
        </details>
      )}
      {schedule && (
        <p>
          Confirmation manuelle en UTC. Seules les échéances comptabilisées
          modifient les soldes.
        </p>
      )}
      {goal && (
        <p>
          Réserver affecte une partie de votre épargne à un objectif sans
          déplacer d’argent.
        </p>
      )}
      {path === "/savings" && (
        <p>
          L’épargne générale correspond au solde du compte. Le disponible exclut
          les réserves et le fonds d’urgence.{" "}
          <Link className="underline" to="/goals">
            Gérer les objectifs
          </Link>
        </p>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        {path === "/savings" &&
          savings.map((a) => (
            <article className={box} key={a.id}>
              <h2>
                {a.name} · {a.profile}
              </h2>
              <p className="text-sm text-muted-foreground">
                {a.active ? "Compte actif" : "Compte inactif"} · {a.code}
              </p>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Épargne générale", a.balance],
                  [
                    "Réservée hors urgence",
                    BigInt(a.reserved) - BigInt(a.emergency),
                  ],
                  ["Fonds d’urgence", a.emergency],
                  ["Argent disponible", BigInt(a.balance) - BigInt(a.reserved)],
                ].map(([title, value], i) => (
                  <div
                    key={String(title)}
                    className={
                      i === 3
                        ? "rounded-xl bg-emerald-500/10 p-3"
                        : "rounded-xl bg-muted/50 p-3"
                    }
                  >
                    <dt className="text-sm text-muted-foreground">{title}</dt>
                    <dd className="break-words font-semibold tabular-nums">
                      {fmt(value, a.code)}
                    </dd>
                  </div>
                ))}
              </dl>
              {BigInt(a.balance) < BigInt(a.reserved) && (
                <p className="text-destructive">
                  Le solde ne couvre plus les réserves.
                </p>
              )}
            </article>
          ))}
        {schedule &&
          schedules.map((s) => (
            <article className={box} key={s.id}>
              <span
                className={
                  s.nextDueDate < today
                    ? "rounded-lg px-3 py-1 text-xs font-medium bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200"
                    : "rounded-lg px-3 py-1 text-xs font-medium bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200"
                }
              >
                {s.nextDueDate < today
                  ? "En retard"
                  : s.nextDueDate === today
                    ? "Aujourd’hui"
                    : "À venir"}
              </span>
              <h2>
                {s.description} · {s.nextDueDate}
              </h2>
              <strong>
                {s.type === "INCOME" ? "Revenu" : "Dépense"} ·{" "}
                {fmt(s.amountMinor, s.currencyCode)}
              </strong>
              <p>
                {s.category.name}
                {s.subCategory && " · " + s.subCategory.name} ·{" "}
                {frequencies[s.frequency]} · {s.account.name}{" "}
                {s.paymentCard?.nickname}
              </p>
              <div className="flex flex-wrap gap-2">
                {Object.entries({
                  POSTED: "Comptabiliser",
                  SKIPPED: "Passer",
                  CANCELLED:
                    s.frequency === "ONCE"
                      ? "Annuler l’échéance"
                      : "Arrêter la série",
                }).map(([action, label]) =>
                  (action === "POSTED" && s.nextDueDate > today) ||
                  (action === "SKIPPED" && s.frequency === "ONCE") ? null : (
                    <Action
                      key={action}
                      label={label}
                      done={done}
                      confirmation={{
                        title: label + " ?",
                        details: [
                          s.description,
                          s.nextDueDate,
                          fmt(s.amountMinor, s.currencyCode),
                          action === "CANCELLED"
                            ? s.frequency === "ONCE"
                              ? "Aucun mouvement ne sera enregistré."
                              : "Les prochaines échéances de la série seront arrêtées."
                            : action === "SKIPPED"
                              ? "Cette échéance sera ignorée."
                              : "Cette opération sera inscrite au compte.",
                        ],
                        destructive: action === "CANCELLED",
                      }}
                      save={async () => {
                        await send({
                          op: "occurrence",
                          id: s.id,
                          due: s.nextDueDate,
                          action,
                        });
                      }}
                    />
                  ),
                )}
              </div>
            </article>
          ))}
        {project &&
          projects.map((p) => (
            <article className={box} key={p.id}>
              <h2>
                {p.name} · {p.startDate} {p.endDate}
              </h2>
              <p>{p.description}</p>
              <strong>Dépenses {fmt(p.spent, p.currencyCode)}</strong>
              {p.budgetAmountMinor && (
                <>
                  <p>
                    Budget {fmt(p.budgetAmountMinor, p.currencyCode)} · Reste{" "}
                    {fmt(
                      BigInt(p.budgetAmountMinor) - BigInt(p.spent),
                      p.currencyCode,
                    )}
                  </p>
                  <progress
                    aria-label="Budget utilisé"
                    value={Number(p.spent)}
                    max={Number(p.budgetAmountMinor)}
                  />
                </>
              )}
              <Action
                done={done}
                save={(v) => send({ op: "phase", id: p.id, status: v.status })}
              >
                <label>
                  Statut
                  <select name="status" defaultValue={p.status}>
                    {options(phases)}
                  </select>
                </label>
              </Action>
              <details>
                <summary>Historique</summary>
                <History id={p.id} />
              </details>
            </article>
          ))}
        {goal &&
          goals.map((g) => (
            <article key={g.id} className={box}>
              <h2 className="text-lg font-semibold">{g.name}</h2>
              <p className="text-sm text-muted-foreground">
                {goalTypes[g.type]} ·{" "}
                {g.financialProfileId
                  ? (profiles.find((p) => p.id === g.financialProfileId)
                      ?.name ?? "Profil inactif")
                  : "Tous les profils"}{" "}
                · {g.currencyCode}
              </p>
              {g.description && <p>{g.description}</p>}
              <strong>
                {fmt(g.saved, g.currencyCode)} sur{" "}
                {fmt(g.targetAmountMinor, g.currencyCode)}
              </strong>
              <Progress
                amount={BigInt(g.saved)}
                target={BigInt(g.targetAmountMinor)}
                label="Progression"
              />
              <p>
                {BigInt(g.saved) >= BigInt(g.targetAmountMinor)
                  ? "Objectif atteint"
                  : "Reste à réserver " +
                    fmt(
                      BigInt(g.targetAmountMinor) - BigInt(g.saved),
                      g.currencyCode,
                    )}
              </p>
              <p className="text-sm text-muted-foreground">
                {g.targetDate
                  ? (g.targetDate < today &&
                    BigInt(g.saved) < BigInt(g.targetAmountMinor)
                      ? "Date cible dépassée · "
                      : "Date cible · ") + g.targetDate
                  : "Sans date cible"}
              </p>
              <GoalEditor goal={g} unit={unit(g.currencyCode)} done={done} />
              <Action
                done={done}
                save={(v) =>
                  send({
                    op: "reserve",
                    id: g.id,
                    accountId: v.account,
                    release: v.mode === "release",
                    amount: parseMoney(v.amount, unit(g.currencyCode)),
                  })
                }
              >
                <label>
                  Compte d’épargne
                  <select name="account" required>
                    {choices(
                      savings.filter(
                        (a) =>
                          a.code === g.currencyCode &&
                          (g.reservedAccounts.includes(a.id) ||
                            (a.active &&
                              (!g.financialProfileId ||
                                g.financialProfileId === a.profileId))),
                      ),
                    )}
                  </select>
                </label>
                <label>
                  Opération
                  <select name="mode">
                    <option>Réserver</option>
                    <option value="release">Libérer</option>
                  </select>
                </label>
                <label>
                  Montant
                  <input required name="amount" inputMode="decimal" />
                </label>
              </Action>
              <GoalHistory goal={g} unit={unit(g.currencyCode)} />
            </article>
          ))}
        {debt &&
          debts.map((d) => {
            const a = accounts.find((x) => x.id === d.linkedAccountId)!;
            const due = BigInt(a.balance) < 0n ? -BigInt(a.balance) : 0n;
            const next = d.nextDueDate ?? a.nextPayment;
            return (
              <article className={box} key={d.id}>
                <h2>
                  {d.name} · {a.name} · {a.profile}
                </h2>
                <div className="rounded-xl bg-muted/50 p-4 space-y-2">
                  <strong className="text-xl">
                    {due === 0n
                      ? "Dette soldée"
                      : "Solde dû " + fmt(due, a.code)}
                  </strong>
                  <p>Montant initial · {fmt(d.originalAmountMinor, a.code)}</p>
                  <p>Capital remboursé dans FinTrack · {fmt(d.paid, a.code)}</p>
                  <Progress
                    label="Réduction du solde initial"
                    amount={BigInt(d.originalAmountMinor) - due}
                    target={BigInt(d.originalAmountMinor)}
                  />
                  {due > BigInt(d.originalAmountMinor) && (
                    <p>Le solde actuel dépasse le montant initial.</p>
                  )}
                </div>
                {due > 0n && (
                  <>
                    <p
                      className={next && next < today ? "text-destructive" : ""}
                    >
                      {next && next < today
                        ? "Échéance dépassée"
                        : "Prochaine échéance"}{" "}
                      · {next ?? "Non définie"}
                      {!d.nextDueDate && next && " (cycle du compte)"}
                    </p>
                    {d.annualInterestRate && (
                      <p>Taux annuel · {d.annualInterestRate} %</p>
                    )}
                    {d.minimumPaymentMinor && (
                      <p>Minimum · {fmt(d.minimumPaymentMinor, a.code)}</p>
                    )}
                    <details>
                      <summary className="cursor-pointer font-medium">
                        Modifier l’échéance
                      </summary>
                      <Action
                        done={done}
                        save={(v) =>
                          send({ op: "debtDue", id: d.id, due: v.due || null })
                        }
                      >
                        <label>
                          Prochaine échéance
                          <input
                            name="due"
                            type="date"
                            defaultValue={d.nextDueDate ?? ""}
                          />
                        </label>
                        <p className="text-sm text-muted-foreground">
                          Effacez la date pour utiliser le cycle du compte, s’il
                          existe.
                        </p>
                      </Action>
                    </details>
                  </>
                )}
                {due > 0n && (
                  <Action
                    label="Enregistrer le remboursement"
                    done={done}
                    save={(v) =>
                      send({
                        op: "pay",
                        id: d.id,
                        accountId: v.account,
                        amount: parseMoney(v.amount, a.unit),
                      })
                    }
                  >
                    <label>
                      Compte source
                      <select name="account" required>
                        {choices(
                          accounts.filter(
                            (x) =>
                              x.active && x.id !== a.id && x.code === a.code,
                          ),
                        )}
                      </select>
                    </label>
                    <label>
                      Capital remboursé
                      <input required name="amount" inputMode="decimal" />
                    </label>
                  </Action>
                )}
              </article>
            );
          })}
      </div>
      {!(
        project
          ? projects
          : debt
            ? debts
            : goal
              ? goals
              : schedule
                ? schedules
                : savings
      ).length && <p role="status">Aucun élément pour le moment.</p>}
      {schedule && <ScheduleHistory fmt={fmt} />}
    </section>
  );
}
