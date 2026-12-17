import { useState } from "react";
import { Calculator } from "lucide-react";
import { useData, box } from "@/lib/api";
import { formatMoney } from "@/lib/format-money";
import type { BudgetOptions } from "./budgets-api";

type Projection = {
  accountCount: number;
  funds: string;
  obligations: string;
  income: string;
  expenses: string;
  reserved: string;
  netTransfers: string;
  available: string;
};
type Props = { month: string; refresh: string };

function Amounts({
  month,
  refresh,
  profile,
  currency,
}: { profile: string; currency: BudgetOptions["currencies"][number] } & Props) {
  const query = new URLSearchParams({ month, currencyCode: currency.code });
  if (profile) query.set("financialProfileId", profile);
  const { data, loading } = useData<Projection>(
    "budgets/forecast?" + query,
    refresh,
  );
  if (!data) return loading;
  if (!data.accountCount)
    return <p>Aucun compte actif admissible pour cette sélection.</p>;
  const money = (n: string) =>
    formatMoney(n, currency.minorUnit, currency.code);
  const negative = BigInt(data.available) < 0n;
  const rows = [
    ["Soldes hors dettes", data.funds],
    ["Crédits et dettes", data.obligations],
    ["Revenus attendus", data.income],
    ["Paiements prévus", (-BigInt(data.expenses)).toString()],
    ["Virements nets", data.netTransfers],
    ["Épargne réservée", (-BigInt(data.reserved)).toString()],
  ];
  return (
    <>
      <div
        role="status"
        className={
          negative
            ? "text-red-700 dark:text-red-300"
            : "text-emerald-700 dark:text-emerald-300"
        }
      >
        <p className="text-3xl font-semibold tracking-tight tabular-nums break-words">
          {money(data.available)}
        </p>
        {negative && <p>Les engagements dépassent les fonds prévus.</p>}
      </div>
      <dl className="grid grid-cols-2 gap-4 rounded-xl bg-muted/40 p-4 text-sm md:grid-cols-3 xl:grid-cols-6">
        {rows.map(([name, value]) => (
          <div key={name}>
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="break-words font-medium tabular-nums">
              {money(value)}
            </dd>
          </div>
        ))}
      </dl>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer font-medium">
          Comment lire cette estimation ?
        </summary>
        <p className="mt-2">
          Le calcul part des comptes actifs déjà ouverts du profil choisi, hors
          placements. Il inclut le solde intégral des crédits et dettes, sans
          déduire une seconde fois les mensualités de remboursement interne.
        </p>
        <p className="mt-2">
          Les opérations en attente et les échéances encore dues, y compris en
          retard, sont projetées jusqu’à la fin du mois choisi en UTC. Les
          virements internes se compensent. Les réserves sont déduites une fois.
          Les plafonds budgétaires ne sont pas des paiements.
        </p>
      </details>
    </>
  );
}

export function BudgetForecast(props: Props) {
  const { data, loading } = useData<BudgetOptions>(
    "budgets/options",
    props.refresh,
  );
  const [profile, setProfile] = useState("");
  const [code, setCode] = useState("CAD");
  if (!data) return loading;
  const currency =
    data.currencies.find((c) => c.code === code) ?? data.currencies[0];
  if (!currency) return <p>Aucune devise active.</p>;
  const select = "mt-1 block w-full rounded-lg border bg-background p-2";
  return (
    <section className={box} aria-label="Prévision">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            <Calculator
              aria-hidden
              className="mr-2 inline size-5 text-violet-500"
            />
            Disponible prévisionnel
          </h2>
          <p className="text-sm text-muted-foreground">
            D’ici fin{" "}
            {new Intl.DateTimeFormat("fr-CA", {
              month: "long",
              year: "numeric",
              timeZone: "UTC",
            }).format(new Date(props.month + "-01"))}
          </p>
        </div>
        <div className="flex max-w-full gap-3 text-sm">
          <label className="min-w-0">
            Profil des comptes
            <select
              className={select}
              value={profile}
              onChange={(e) => setProfile(e.target.value)}
            >
              <option value="">Tous les profils</option>
              {data.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Devise
            <select
              className={select}
              value={currency.code}
              onChange={(e) => setCode(e.target.value)}
            >
              {data.currencies.map((c) => (
                <option key={c.code}>{c.code}</option>
              ))}
            </select>
          </label>
        </div>
      </header>
      <Amounts {...props} profile={profile} currency={currency} />
    </section>
  );
}
