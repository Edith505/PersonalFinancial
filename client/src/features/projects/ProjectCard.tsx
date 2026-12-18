import { useState } from "react";
import { ChartPie, History } from "lucide-react";
import { Action, api, box, useData } from "@/lib/api";
import { formatMoney } from "@/lib/format-money";
import { Button } from "@/components/ui/button";
import type { Plan } from "@/pages/PlanningPage";
import type { TransactionsResponse } from "@/features/transactions/transactions-api";

const phases: Record<string, string> = {
  ACTIVE: "En cours",
  PLANNED: "Prévu",
  PAUSED: "En pause",
  COMPLETED: "Terminé",
  ARCHIVED: "Archivé",
};
export function ProjectStatus({ status = "ACTIVE" }: { status?: string }) {
  return (
    <label>
      Statut
      <select name="status" defaultValue={status}>
        {Object.entries(phases).map(([key, label]) => (
          <option value={key} key={key}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
function ProjectHistory({ id }: { id: string }) {
  const [page, set] = useState(1);
  const { data, loading } = useData<TransactionsResponse>(
    "transactions?projectId=" +
      encodeURIComponent(id) +
      "&pageSize=10&page=" +
      page,
  );
  if (!data) return loading;
  const pages = data.pagination.totalPages;
  return (
    <div className="space-y-3 pt-3 text-sm">
      {!data.items.length && <p>Aucune transaction associée.</p>}
      {data.items.map((t) => (
        <div
          key={t.id}
          className="flex flex-wrap justify-between gap-2 border-b pb-3"
        >
          <div className="min-w-0">
            <strong>{t.description}</strong>
            <p className="text-muted-foreground">
              {t.transactionDate.slice(0, 10)} · {t.account.name} ·{" "}
              {t.category?.name ?? "Sans catégorie"}
            </p>
          </div>
          <div className="text-right tabular-nums">
            <span className={t.status === "CANCELLED" ? "line-through" : ""}>
              {formatMoney(t.amountMinor, t.minorUnit, t.currencyCode)}
            </span>
            <p className="text-xs text-muted-foreground">
              {
                {
                  POSTED: "Comptabilisée",
                  PENDING: "En attente",
                  CANCELLED: "Annulée",
                }[t.status]
              }
            </p>
          </div>
        </div>
      ))}
      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => set(page - 1)}
          >
            Précédent
          </Button>
          {page} / {pages}
          <Button
            variant="outline"
            disabled={page >= pages}
            onClick={() => set(page + 1)}
          >
            Suivant
          </Button>
        </div>
      )}
    </div>
  );
}
const percent = (value: bigint, total: bigint) =>
  total > 0n ? Number((value * 1000n) / total) / 10 : 0;
const label = (value: number) => value.toLocaleString("fr-CA") + " %";
export function ProjectCard({
  project: p,
  unit,
  profile,
  done,
}: {
  project: Plan["projects"][number];
  unit: number;
  profile: string;
  done: () => void;
}) {
  const [open, setOpen] = useState(false);
  const money = (n: string | bigint) =>
    formatMoney(String(n), unit, p.currencyCode);
  const spent = BigInt(p.spent);
  const budget =
    p.budgetAmountMinor === null ? null : BigInt(p.budgetAmountMinor);
  const remaining = budget === null ? null : budget - spent;
  const over = remaining !== null && remaining < 0n;
  const used = percent(spent, budget ?? 0n);
  return (
    <article className={box + " break-words"}>
      <header className="flex flex-wrap justify-between items-start gap-2">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold">{p.name}</h2>
          <p className="text-sm text-muted-foreground">
            {profile} · {p.currencyCode}
          </p>
        </div>
        <span className="rounded-full bg-muted px-3 py-1 text-xs font-medium">
          {phases[p.status]}
        </span>
      </header>
      <p className="text-sm">
        {p.endDate
          ? "Du " + p.startDate + " au " + p.endDate
          : "À partir du " + p.startDate}
      </p>
      {p.description && (
        <p className="text-sm text-muted-foreground">{p.description}</p>
      )}
      <div className="space-y-3 rounded-xl bg-muted/50 p-4">
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt>Budget initial</dt>
            <dd className="font-semibold">
              {budget === null ? "Non défini" : money(budget)}
            </dd>
          </div>
          <div>
            <dt>Dépenses</dt>
            <dd className="font-semibold">{money(spent)}</dd>
          </div>
          {remaining !== null && (
            <div className={over ? "text-destructive" : ""}>
              <dt>{over ? "Dépassement" : "Reste"}</dt>
              <dd className="font-semibold">
                {money(over ? -remaining : remaining)}
              </dd>
            </div>
          )}
        </dl>
        {budget !== null && (
          <div>
            <p className="mb-2 text-sm">Budget utilisé · {label(used)}</p>
            <progress
              aria-label="Budget utilisé"
              aria-valuetext={label(used)}
              value={Math.min(100, used)}
              max={100}
              className={
                "block h-2 w-full " +
                (over ? "accent-red-600" : "accent-indigo-500")
              }
            />
          </div>
        )}
      </div>
      <h3 className="font-medium">
        <ChartPie aria-hidden className="mr-2 inline size-4 text-violet-500" />
        Répartition par catégorie
      </h3>
      {!p.breakdown.length && (
        <p className="text-sm text-muted-foreground">
          Aucune dépense comptabilisée.
        </p>
      )}
      {p.breakdown.map((row) => {
        const share = percent(BigInt(row.amountMinor), spent);
        return (
          <div key={row.categoryId ?? "none"} className="space-y-1 text-sm">
            <div className="flex flex-wrap justify-between gap-2">
              <span>{row.name}</span>
              <span className="tabular-nums">
                {money(row.amountMinor)} · {label(share)}
              </span>
            </div>
            <progress
              className="block h-1.5 w-full accent-teal-500"
              aria-label={row.name}
              max={100}
              value={share}
            />
          </div>
        );
      })}
      <details
        className="border-t pt-3"
        onToggle={(e) => setOpen(e.currentTarget.open)}
      >
        <summary className="cursor-pointer font-medium">
          <History aria-hidden className="mx-1 inline size-4 text-sky-500" />
          Historique
        </summary>
        {open && <ProjectHistory id={p.id} />}
      </details>
      <details>
        <summary className="cursor-pointer font-medium">
          Modifier le statut
        </summary>
        <Action
          done={done}
          save={(v) =>
            api("planning", { op: "phase", id: p.id, status: v.status })
          }
        >
          <ProjectStatus status={p.status} />
          <p className="text-sm text-muted-foreground">
            Seuls les projets en cours acceptent de nouvelles dépenses.
          </p>
        </Action>
      </details>
    </article>
  );
}
