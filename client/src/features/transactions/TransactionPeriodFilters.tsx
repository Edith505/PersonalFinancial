import { useId } from "react";
import { Button } from "@/components/ui/button";
import type { TransactionStatusFilter } from "./transactions-api";

interface Props {
  month: string;
  status: TransactionStatusFilter;
  onApply: (month: string, status: TransactionStatusFilter) => void;
}

const fieldClass =
  "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

export function TransactionPeriodFilters({ month, status, onApply }: Props) {
  const helpId = useId();
  return (
    <section
      aria-label="Filtres par mois et statut"
      className="space-y-3 rounded-2xl border bg-card p-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Mois (facultatif, UTC)
          <input
            type="month"
            min="2000-01"
            max="2099-12"
            value={month}
            onChange={({ target }) => {
              if (target.validity.valid) onApply(target.value, status);
            }}
            aria-describedby={helpId}
            className={fieldClass}
          />
        </label>
        <label className="text-sm font-medium">
          Statut
          <select
            value={status}
            onChange={(event) =>
              onApply(month, event.target.value as TransactionStatusFilter)
            }
            className={fieldClass}
          >
            <option value="ALL">Tous les statuts</option>
            <option value="POSTED">Comptabilisées</option>
            <option value="PENDING">En attente</option>
            <option value="CANCELLED">Annulées</option>
          </select>
        </label>
      </div>
      <p id={helpId} className="text-sm text-muted-foreground">
        Le mois porte sur la date de transaction en UTC. Laissez le mois vide
        pour consulter toutes les dates.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={!month && status === "ALL"}
        onClick={() => onApply("", "ALL")}
      >
        Toutes les dates et tous les statuts
      </Button>
    </section>
  );
}
