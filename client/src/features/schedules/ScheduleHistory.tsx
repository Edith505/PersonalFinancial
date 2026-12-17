import { useState } from "react";
import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useData, box } from "@/lib/api";
import { frequencyLabels } from "@/features/cards/cycle";

interface Entry {
  id: string;
  dueDate: string;
  createdAt: string;
  status: "PLANNED" | "POSTED" | "SKIPPED" | "CANCELLED";
  scheduledTransaction: {
    description: string;
    type: string;
    currencyCode: string;
    amountMinor: string;
    frequency: string;
    account: { name: string };
    paymentCard: { nickname: string; last4: string } | null;
  };
}
const date = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function ScheduleHistory({
  fmt,
}: {
  fmt: (n: string, c: string) => string;
}) {
  const [page, setPage] = useState(1);
  const { data, loading } = useData<{
    items: Entry[];
    total: number;
    pages: number;
  }>("planning/history?page=" + page);
  return (
    <section className={box} aria-labelledby="history-title">
      <h2
        id="history-title"
        className="flex items-center gap-2 text-lg font-semibold"
      >
        <History
          className="size-5 text-indigo-600 dark:text-indigo-300"
          aria-hidden
        />
        Historique des échéances
      </h2>
      {!data ? (
        loading
      ) : !data.total ? (
        <p className="text-sm text-muted-foreground">
          Aucune échéance traitée.
        </p>
      ) : (
        <>
          <ul className="divide-y">
            {data.items.map((entry) => {
              const s = entry.scheduledTransaction;
              const posted = entry.status === "POSTED";
              const label = posted
                ? "Comptabilisée"
                : entry.status === "SKIPPED"
                  ? "Ignorée"
                  : entry.status === "PLANNED"
                    ? "Planifiée"
                    : s.frequency === "ONCE"
                      ? "Annulée"
                      : "Série arrêtée";
              return (
                <li
                  key={entry.id}
                  className="flex flex-wrap justify-between gap-3 py-4 text-sm"
                >
                  <div className="min-w-0 space-y-1">
                    <strong>{s.description}</strong>
                    <p>
                      {frequencyLabels[s.frequency]} · {s.account.name}
                      {s.paymentCard &&
                        " · " +
                          s.paymentCard.nickname +
                          " •••• " +
                          s.paymentCard.last4}
                    </p>
                    <p className="text-muted-foreground">
                      Échéance du {entry.dueDate} · Traitement le{" "}
                      {date.format(new Date(entry.createdAt))} UTC
                    </p>
                  </div>
                  <div className="space-y-1 sm:text-right">
                    <p className="font-semibold tabular-nums">
                      {s.type === "INCOME" ? "Revenu" : "Dépense"} ·{" "}
                      {fmt(s.amountMinor, s.currencyCode)}
                    </p>
                    <p
                      className={
                        posted
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-muted-foreground"
                      }
                    >
                      {label}
                      {!posted && " · Sans effet sur le solde"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
          {data.pages > 1 && (
            <nav
              aria-label="Pages de l’historique"
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <Button
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage(page - 1)}
              >
                Précédent
              </Button>
              <span>
                Page {page} sur {data.pages}
              </span>
              <Button
                variant="outline"
                disabled={page === data.pages}
                onClick={() => setPage(page + 1)}
              >
                Suivant
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
