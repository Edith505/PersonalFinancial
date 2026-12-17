import { Link } from "react-router";
import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { useState } from "react";
import {
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import { useData, box } from "@/lib/api";
import { formatMoney } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
type Named = { id: string; name: string };
type Choices = {
  accounts: (Named & { currencyCode: string })[];
  profiles: Named[];
  categories: (Named & { type: string })[];
  projects: Named[];
  currencies: { code: string }[];
  cards: { id: string; nickname: string; last4: string }[];
};
type Row = {
  id: string;
  transactionDate: string;
  description: string;
  type: string;
  amountMinor: string;
  category: Named | null;
  project: Named | null;
  account: Named;
  financialProfile: Named;
  paymentCard: { nickname: string; last4: string } | null;
};
type Report = { rows: Row[]; unit: number; created: string };
const dimensions = {
  month: "Mois",
  category: "Catégorie",
  account: "Compte",
  card: "Carte",
  project: "Projet",
  profile: "Profil",
};
function group(row: Row, key: string) {
  switch (key) {
    case "category":
      return row.category?.name ?? "Sans catégorie";
    case "project":
      return row.project?.name ?? "Sans projet";
    case "account":
      return row.account.name;
    case "profile":
      return row.financialProfile.name;
    case "card":
      return row.paymentCard
        ? row.paymentCard.nickname + " •••• " + row.paymentCard.last4
        : "Sans carte";
    default:
      return row.transactionDate.slice(0, 7);
  }
}
export function ReportsPage({
  path,
  card,
  code,
  month,
}: {
  path: string;
  card?: string;
  code?: string;
  month?: string;
}) {
  const opts = useData<Choices>("reports/options");
  const today = new Date().toISOString().slice(0, 10);
  const [params, set] = useState(
    () =>
      new URLSearchParams({
        from: (month ?? today.slice(0, 7)) + "-01",
        to: month
          ? new Date(
              Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
            )
              .toISOString()
              .slice(0, 10)
          : today,
        currencyCode: code ?? "CAD",
        ...(card ? { paymentCardId: card } : {}),
        ...(path === "/income" ? { type: "INCOME" } : {}),
      }),
  );
  const [dimension, choose] = useState(
    path === "/income" ? "category" : "month",
  );
  const report = useData<Report>("reports?" + params.toString());
  if (!opts.data) return opts.loading;
  const o = opts.data;
  const filters: [string, string, Named[]][] = [
    ["financialProfileId", "Profil", o.profiles],
    [
      "accountId",
      "Compte",
      o.accounts.map((a) => ({ ...a, name: a.name + " · " + a.currencyCode })),
    ],
    [
      "categoryId",
      "Catégorie",
      o.categories.map((c) => ({
        ...c,
        name: c.name + (c.type === "INCOME" ? " (revenu)" : " (dépense)"),
      })),
    ],
    [
      "paymentCardId",
      "Carte",
      o.cards.map((c) => ({ id: c.id, name: c.nickname + " •••• " + c.last4 })),
    ],
    ["projectId", "Projet", o.projects],
    [
      "type",
      "Type",
      [
        { id: "INCOME", name: "Revenus" },
        { id: "EXPENSE", name: "Dépenses" },
      ],
    ],
  ];
  const currency = params.get("currencyCode")!;
  const money = (n: bigint) =>
    formatMoney(String(n), report.data?.unit ?? 2, currency);
  const map = new Map<string, { income: bigint; expense: bigint }>();
  let income = 0n,
    expense = 0n;
  for (const row of report.data?.rows ?? []) {
    const key = group(row, dimension),
      entry = map.get(key) ?? { income: 0n, expense: 0n };
    if (row.type === "INCOME") {
      income += BigInt(row.amountMinor);
      entry.income += BigInt(row.amountMinor);
    } else {
      expense += BigInt(row.amountMinor);
      entry.expense += BigInt(row.amountMinor);
    }
    map.set(key, entry);
  }
  const scale = 10 ** (report.data?.unit ?? 2);
  const chart = Array.from(map, ([name, v]) => ({
    name,
    Revenus: Number(v.income) / scale,
    Dépenses: Number(v.expense) / scale,
  }));
  return (
    <section className="space-y-5 report">
      <h1 className="flex items-center gap-3 text-3xl font-semibold"><ModuleIcon path={path} className="size-7 print:hidden" />
        {path === "/income"
          ? "Revenus"
          : path === "/analytics"
            ? "Analyses"
            : "Rapport financier"}
      </h1>
      {path==="/income"&&<Link className="inline-flex text-sm font-medium underline print:hidden" to="/transactions?type=INCOME">Consulter ou ajouter un revenu</Link>}
      <form
        className={box + " action print:hidden"}
        onSubmit={(e) => {
          e.preventDefault();
          const q = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v) q.set(k, String(v));
          });
          set(q);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <label>
            Du (UTC)
            <input
              type="date"
              required
              name="from"
              defaultValue={params.get("from")!}
            />
          </label>
          <label>
            Au inclus (UTC)
            <input
              type="date"
              required
              name="to"
              defaultValue={params.get("to")!}
            />
          </label>
          <label>
            Devise
            <select required name="currencyCode" defaultValue={currency}>
              {o.currencies.map((c) => (
                <option key={c.code}>{c.code}</option>
              ))}
            </select>
          </label>
          {filters.map(([key, label, list]) =>
            (key === "type" && path === "/income") ||
            (key === "paymentCardId" && card) ? (
              <input
                key={key}
                type="hidden"
                name={key}
                value={params.get(key)!}
              />
            ) : (
              <label key={key}>
                {label}
                <select name={key} defaultValue={params.get(key) ?? ""}>
                  <option value="">Tout</option>
                  {list.map((x) => (
                    <option value={x.id} key={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
        </div>
        <Button type="submit">Générer le rapport</Button>
      </form>
      {!report.data ? (
        report.loading
      ) : (
        <>
          <div className={box}>
            <p>
              Du {params.get("from")} au {params.get("to")} inclus · UTC ·{" "}
              {currency}
            </p>
            <p>
              {filters
                .filter(([key]) => params.has(key))
                .map(
                  ([key, label, list]) =>
                    label +
                    " · " +
                    list.find((x) => x.id === params.get(key))?.name,
                )
                .join(" / ")}
            </p>
            <p className="text-sm">
              Généré le {new Date(report.data.created).toLocaleString("fr-CA")}{" "}
              · Opérations comptabilisées, hors virements et ajustements
            </p>
            <div className="grid gap-4 md:grid-cols-3 text-lg font-semibold">
              <p>Revenus {money(income)}</p>
              <p>Dépenses {money(expense)}</p>
              <p>Net {money(income - expense)}</p>
            </div>
            <div className="flex gap-4 flex-wrap print:hidden">
              <label>
                Regrouper par{" "}
                <select
                  className="bg-background border rounded-lg p-2"
                  value={dimension}
                  onChange={(e) => choose(e.target.value)}
                >
                  {Object.entries(dimensions).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <Button onClick={() => window.print()}>Imprimer / PDF</Button>
            </div>
          </div>
          {chart.length === 0 ? (
            <p>Aucune opération pour cette sélection.</p>
          ) : (
            <>
              <div className={box + " print:hidden"}>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={chart}>
                    <CartesianGrid vertical={false} strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Revenus" fill="#0d9488" />
                    <Bar dataKey="Dépenses" fill="#6366f1" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>
                        {dimensions[dimension as keyof typeof dimensions]}
                      </th>
                      <th>Revenus</th>
                      <th>Dépenses</th>
                      <th>Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from(map, ([key, v]) => (
                      <tr key={key}>
                        <td>{key}</td>
                        <td>{money(v.income)}</td>
                        <td>{money(v.expense)}</td>
                        <td>{money(v.income - v.expense)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="overflow-x-auto">
                <table>
                  <thead>
                    <tr>
                      <th>Date UTC</th>
                      <th>Description</th>
                      <th>Compte / profil</th>
                      <th>Catégorie / projet</th>
                      <th>Montant</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.data.rows.map((r) => (
                      <tr key={r.id}>
                        <td>{r.transactionDate.slice(0, 10)}</td>
                        <td>
                          {r.description} {r.paymentCard && group(r, "card")}
                        </td>
                        <td>
                          {r.account.name} · {r.financialProfile.name}
                        </td>
                        <td>
                          {r.category?.name} {r.project?.name}
                        </td>
                        <td>
                          {money(
                            BigInt(r.amountMinor) *
                              (r.type === "INCOME" ? 1n : -1n),
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
