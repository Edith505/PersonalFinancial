import { ExportButtons, type Section } from "@/features/reports/ExportButtons";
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
  owner: string;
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
  paymentCard: { id: string; nickname: string; last4: string } | null;
};
type Report = {
  summary?: {
    columns: string[];
    lines: { labels: string[]; amounts: (string | null)[] }[];
    note: string;
  };
  rows: Row[];
  unit: number;
  created: string;
};
const kinds: Record<string, string> = {
  flow: "Flux de trésorerie",
  income: "Revenus",
  expense: "Dépenses",
  budgets: "Budgets",
  accounts: "Comptes",
  cards: "Cartes",
  debts: "Dettes",
  savings: "Épargne",
  projects: "Projets",
};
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
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [draft, pick] = useState(path === "/income" ? "income" : "flow");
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
  const kind =
    params.get("kind") ??
    (params.get("type") === "INCOME"
      ? "income"
      : params.get("type") === "EXPENSE"
        ? "expense"
        : "flow");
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
  const visible = filters.filter(([key]) => {
    if (key === "type")
      return (
        draft === "cards" ||
        (draft === "flow" && (path === "/analytics" || !!card))
      );
    if (
      key === "financialProfileId" ||
      ["flow", "income", "expense", "cards"].includes(draft)
    )
      return true;
    if (draft === "budgets") return key === "categoryId";
    if (draft === "projects") return key === "projectId";
    return key === "accountId";
  });
  const currency = params.get("currencyCode")!;
  const money = (n: bigint) =>
    formatMoney(String(n), report.data?.unit ?? 2, currency);
  const labels = new Map<string, string>();
  const map = new Map<string, { income: bigint; expense: bigint }>();
  let income = 0n,
    expense = 0n;
  for (const row of report.data?.rows ?? []) {
    const label = group(row, dimension);
    const id = (
      {
        account: row.account.id,
        profile: row.financialProfile.id,
        card: row.paymentCard?.id,
        category: row.category?.id,
        project: row.project?.id,
      } as Record<string, string | undefined>
    )[dimension];
    const identity = JSON.stringify([label, id]);
    if (!labels.has(identity)) {
      let candidate = label;
      for (let n = 2; map.has(candidate); n++)
        candidate = label + " (" + n + ")";
      labels.set(identity, candidate);
    }
    const key = labels.get(identity)!,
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
  const summary = report.data?.summary;
  const title = kinds[kind]!;
  const meta = [
    "Propriétaire · " + o.owner,
    "Du " +
      params.get("from") +
      " au " +
      params.get("to") +
      " inclus · UTC · " +
      currency,
    filters
      .filter(([k]) => params.has(k))
      .map(
        ([k, label, list]) =>
          label +
          " · " +
          (list.find((x) => x.id === params.get(k))?.name ?? "Indisponible"),
      )
      .join(" / ") || "Tous les profils et comptes",
    report.data
      ? "Généré le " + new Date(report.data.created).toLocaleString("fr-CA")
      : "",
    summary?.note ??
      "Opérations comptabilisées, hors virements et ajustements.",
  ];
  if (summary ? !summary.lines.length : !chart.length)
    meta.push("Aucune donnée pour cette sélection.");
  const sections: Section[] = [];
  if (summary) {
    const rows = summary.lines.map((line) => [
      ...line.labels,
      ...line.amounts.map((v) => (v === null ? "Non défini" : BigInt(v))),
    ]);
    const first = summary.lines[0];
    if (first)
      rows.push([
        kind === "budgets" ? "Total des lignes" : "Total",
        ...first.labels.slice(1).map(() => ""),
        ...first.amounts.map((_, i) =>
          summary.lines.every((l) => l.amounts[i] === null)
            ? "Non défini"
            : summary.lines.reduce((n, l) => n + BigInt(l.amounts[i] ?? 0), 0n),
        ),
      ]);
    sections.push({ headers: summary.columns, rows });
  } else {
    sections.push({
      headers: [
        dimensions[dimension as keyof typeof dimensions],
        "Revenus",
        "Dépenses",
        "Net",
      ],
      rows: [
        ...Array.from(map, ([name, v]) => [
          name,
          v.income,
          v.expense,
          v.income - v.expense,
        ]),
        ["Total", income, expense, income - expense],
      ],
    });
    sections.push({
      headers: [
        "Date UTC",
        "Description",
        "Compte",
        "Profil",
        "Catégorie",
        "Projet",
        "Carte",
        "Montant",
      ],
      rows: (report.data?.rows ?? []).map((r) => [
        r.transactionDate.slice(0, 10),
        r.description,
        r.account.name,
        r.financialProfile.name,
        r.category?.name ?? "",
        r.project?.name ?? "",
        r.paymentCard ? group(r, "card") : "",
        BigInt(r.amountMinor) * (r.type === "INCOME" ? 1n : -1n),
      ]),
    });
  }
  return (
    <section className="space-y-5 report">
      <h1 className="flex items-center gap-3 text-3xl font-semibold">
        <ModuleIcon path={path} className="size-7 print:hidden" />
        {path === "/income"
          ? "Revenus"
          : path === "/analytics"
            ? "Analyses"
            : "Centre de rapports"}
      </h1>
      {path === "/income" && (
        <Link
          className="inline-flex text-sm font-medium underline print:hidden"
          to="/transactions?type=INCOME"
        >
          Consulter ou ajouter un revenu
        </Link>
      )}
      <form
        className={box + " action print:hidden"}
        onSubmit={(e) => {
          e.preventDefault();
          const q = new URLSearchParams();
          new FormData(e.currentTarget).forEach((v, k) => {
            if (v) q.set(k, String(v));
          });
          if (draft === "income" || draft === "expense")
            q.set("type", draft.toUpperCase());
          else if (draft !== "flow") q.set("kind", draft);
          choose(
            draft === "cards"
              ? "card"
              : draft === "expense" || draft === "income"
                ? "category"
                : "month",
          );
          if (q.toString() === params.toString()) report.reload();
          set(q);
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {path === "/reports" && !card && (
            <label>
              Rapport
              <select value={draft} onChange={(e) => pick(e.target.value)}>
                {Object.entries(kinds).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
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
          {visible.map(([key, label, list]) =>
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
        <p className="text-sm text-muted-foreground">
          Propriétaire · {o.owner} · Période maximale de 366 jours
        </p>
        <Button type="submit">Générer le rapport</Button>
      </form>
      {!report.data ? (
        report.loading
      ) : (
        <>
          <div className={box}>
            <h2 className="text-xl font-semibold">{title}</h2>
            <div className="space-y-1 text-sm text-muted-foreground">
              {meta.map((m, i) => (
                <p key={i}>{m}</p>
              ))}
            </div>
            {!summary && (
              <>
                <div className="grid gap-4 md:grid-cols-3 text-lg font-semibold">
                  <p>Revenus {money(income)}</p>
                  <p>Dépenses {money(expense)}</p>
                  <p>Net {money(income - expense)}</p>
                </div>
                <label className="print:hidden">
                  Regrouper par{" "}
                  <select
                    className="rounded-lg border bg-background p-2"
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
              </>
            )}
            <ExportButtons
              document={{
                title,
                meta,
                sections,
                unit: report.data.unit,
                currency,
                file: [
                  "FinTrack",
                  kind,
                  currency,
                  params.get("from"),
                  params.get("to"),
                ].join("-"),
              }}
            />
          </div>

          {!summary && chart.length > 0 && (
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
          )}
          {sections.map(
            ({ headers, rows }, i) =>
              rows.length > 0 && (
                <div key={i} className="overflow-x-auto">
                  <table>
                    <caption className="py-2 text-left font-semibold">
                      {i
                        ? "Détail des opérations"
                        : summary
                          ? title
                          : "Synthèse"}
                    </caption>
                    <thead>
                      <tr>
                        {headers.map((h) => (
                          <th scope="col" key={h}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, j) => (
                        <tr
                          key={j}
                          className={
                            !i && j === rows.length - 1
                              ? "bg-muted font-semibold"
                              : ""
                          }
                        >
                          {r.map((v, k) => (
                            <td
                              key={k}
                              className={
                                typeof v === "bigint" ? "tabular-nums" : ""
                              }
                            >
                              {typeof v === "bigint" ? money(v) : v}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ),
          )}
        </>
      )}
    </section>
  );
}
