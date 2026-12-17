import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { Link } from "react-router";
import type { DashboardData } from "@/features/dashboard/dashboard-api";
import { useData, box } from "@/lib/api";
import type { Plan } from "./PlanningPage";
import type { BudgetsResponse } from "@/features/budgets/budgets-api";
import { formatMoney } from "@/lib/format-money";
function Progress({
  label,
  value,
  target,
}: {
  label: string;
  value: string;
  target: string;
}) {
  const total = BigInt(target);
  if (total <= 0n) return null;
  const tenths = (BigInt(value) * 1000n) / total;
  const percent =
    Number(tenths < 0n ? 0n : tenths > 1000n ? 1000n : tenths) / 10;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={percent}
      className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
    >
      <div
        className="ft-progress h-full origin-left rounded-full bg-blue-600 dark:bg-blue-400"
        style={{ transform: "scaleX(" + percent / 100 + ")" }}
      />
    </div>
  );
}

export function Overview({
  data,
  account,
  profile,
}: {
  data: DashboardData;
  account: string;
  profile: string;
}) {
  const code = data.currency.code;
  const plan = useData<Plan>("planning", data.asOf);
  const budgets = useData<BudgetsResponse>(
    "budgets?month=" +
      data.period.month +
      "&currencyCode=" +
      code +
      (profile ? "&financialProfileId=" + encodeURIComponent(profile) : ""),
    data.asOf,
  );
  if (!plan.data) return plan.loading;
  const money = (n: string | bigint) =>
    formatMoney(String(n), data.currency.minorUnit, code);
  const accounts = plan.data.accounts.filter(
    (a) =>
      a.code === code &&
      (!account || a.id === account) &&
      (!profile || a.profileId === profile),
  );
  const liquid = accounts
    .filter((a) =>
      ["CHECKING", "SAVINGS", "CASH", "MOBILE_MONEY"].includes(a.type),
    )
    .reduce((v, a) => v + BigInt(a.balance) - BigInt(a.reserved), 0n);
  const debt = accounts.reduce(
    (v, a) =>
      ["LIABILITY", "CREDIT"].includes(a.type) && BigInt(a.balance) < 0n
        ? v - BigInt(a.balance)
        : v,
    0n,
  );
  const prev = BigInt(data.cashFlow.at(-2)?.expensesMinor ?? 0);
  const due = plan.data.schedules.filter(
    (s) =>
      s.currencyCode === code &&
      (!profile || s.financialProfileId === profile) &&
      (!account || s.accountId === account),
  );
  const match = (p: {
    currencyCode: string;
    financialProfileId: string | null;
  }) =>
    p.currencyCode === code && (!profile || p.financialProfileId === profile);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <article className={box}>
        <h2>
          <ModuleIcon
            path="/accounts"
            className="mr-2 inline-block size-5 align-text-bottom"
          />
          Liquidités hors réserves
        </h2>
        <strong key={money(liquid)} className="ft-amount text-2xl">
          {money(liquid)}
        </strong>
        <p>Crédits et dettes à rembourser · {money(debt)}</p>
        {prev > 0n && (
          <p>
            Évolution des dépenses sur un mois ·{" "}
            {Number(
              ((BigInt(data.activity.expensesMinor) - prev) * 1000n) / prev,
            ) / 10}{" "}
            %
          </p>
        )}
      </article>
      <article className={box}>
        <h2>
          <Link to="/schedule">
            <ModuleIcon
              path="/schedule"
              className="mr-2 inline-block size-5 align-text-bottom"
            />
            Prochaines échéances
          </Link>
        </h2>
        {due.slice(0, 5).map((s) => (
          <p key={s.id}>
            {s.nextDueDate} · {s.description} · {s.type==="INCOME"?"Revenu":"Dépense"} de {money(s.amountMinor)}
          </p>
        ))}
        {!due.length && <p>Aucune échéance.</p>}
      </article>
      {!account && (
        <>
          <article className={box}>
            <h2>
              <Link to="/budgets">
                <ModuleIcon
                  path="/budgets"
                  className="mr-2 inline-block size-5 align-text-bottom"
                />
                Budgets du mois
              </Link>
            </h2>
            {budgets.data
              ? budgets.data.items.length
                ? budgets.data.items.slice(0, 4).map((b) => (
                    <div key={b.id}>
                      {b.name} · Reste {money(b.totals.remainingMinor)}
                      <Progress
                        label={"Budget utilisé pour " + b.name}
                        value={b.totals.coveredSpentMinor}
                        target={b.totals.plannedMinor}
                      />
                    </div>
                  ))
                : "Aucun budget."
              : budgets.loading}
          </article>
          <article className={box}>
            <h2>
              <Link to="/goals">
                <ModuleIcon
                  path="/goals"
                  className="mr-2 inline-block size-5 align-text-bottom"
                />
                Objectifs
              </Link>{" "}
              et <Link to="/projects">projets</Link>
            </h2>
            {plan.data.goals
              .filter(match)
              .slice(0, 4)
              .map((g) => (
                <div key={g.id}>
                  {g.name} · {money(g.saved)} sur {money(g.targetAmountMinor)}
                  <Progress
                    label={"Épargne pour " + g.name}
                    value={g.saved}
                    target={g.targetAmountMinor}
                  />
                </div>
              ))}
            {plan.data.projects
              .filter(match)
              .slice(0, 4)
              .map((p) => (
                <p key={p.id}>
                  {p.name} · {money(p.spent)} dépensés
                </p>
              ))}
            <Link className="underline" to="/cards">
              Consulter les cartes
            </Link>
          </article>
        </>
      )}
    </div>
  );
}
