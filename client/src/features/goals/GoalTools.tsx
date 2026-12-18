import { goalTypes } from "./goal-types";
import { useState } from "react";
import { Action, api, useData } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { parseMoney } from "@/lib/parse-money";
import { formatMoney } from "@/lib/format-money";
import type { Plan } from "@/pages/PlanningPage";

type Goal = Plan["goals"][number];

export function GoalEditor({
  goal,
  unit,
  done,
}: {
  goal: Goal;
  unit: number;
  done: () => void;
}) {
  const [editing, set] = useState(false);
  const digits = goal.targetAmountMinor.padStart(unit + 1, "0");
  const value = unit
    ? digits.slice(0, -unit) + "," + digits.slice(-unit)
    : digits;
  return (
    <div className="space-y-3">
      <Button
        variant="outline"
        onClick={() => set(!editing)}
        aria-expanded={editing}
      >
        {editing ? "Annuler" : "Modifier l’objectif"}
      </Button>
      {editing && (
        <Action
          done={done}
          label="Enregistrer les modifications"
          save={(v) =>
            api("planning", {
              op: "editGoal",
              id: goal.id,
              name: v.name,
              description: v.description,
              type: v.type,
              targetDate: v.end || null,
              targetAmountMinor: parseMoney(v.amount, unit),
            })
          }
        >
          <label>
            Nom
            <input
              required
              maxLength={100}
              name="name"
              defaultValue={goal.name}
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              maxLength={1000}
              defaultValue={goal.description ?? ""}
            />
          </label>
          <label>
            Type
            <select name="type" defaultValue={goal.type}>
              {Object.entries(goalTypes).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Montant cible ({goal.currencyCode})
            <input
              name="amount"
              inputMode="decimal"
              required
              defaultValue={value}
            />
          </label>
          <label>
            Date cible
            <input
              type="date"
              name="end"
              defaultValue={goal.targetDate ?? ""}
            />
          </label>
        </Action>
      )}
    </div>
  );
}

type Entry = {
  id: string;
  amountMinor: string;
  contributionDate: string;
  account: { name: string };
};
export function Contributions({ goal, unit }: { goal: Goal; unit: number }) {
  const [page, set] = useState(1);
  const { data, loading } = useData<{ total: number; items: Entry[] }>(
    "planning/contributions?goalId=" +
      encodeURIComponent(goal.id) +
      "&page=" +
      page,
  );
  if (!data) return loading;
  return (
    <div className="mt-3 space-y-3 text-sm">
      {data.total === 0 && <p>Aucune contribution pour le moment.</p>}
      {data.items.map((c) => (
        <div
          className="flex flex-wrap justify-between gap-2 border-b pb-2"
          key={c.id}
        >
          <div>
            {BigInt(c.amountMinor) < 0n ? "Libération" : "Réservation"} ·{" "}
            {c.account.name}
            <p className="text-xs text-muted-foreground">
              {new Date(c.contributionDate).toLocaleString("fr-CA")}
            </p>
          </div>
          <strong className="tabular-nums">
            {formatMoney(c.amountMinor, unit, goal.currencyCode)}
          </strong>
        </div>
      ))}
      {data.total > 10 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => set(page - 1)}
          >
            Précédent
          </Button>
          {page} / {Math.ceil(data.total / 10)}
          <Button
            variant="outline"
            disabled={page * 10 >= data.total}
            onClick={() => set(page + 1)}
          >
            Suivant
          </Button>
        </div>
      )}
    </div>
  );
}
export function GoalHistory(props: { goal: Goal; unit: number }) {
  const [open, set] = useState(false);
  return (
    <details onToggle={(e) => set(e.currentTarget.open)}>
      <summary className="cursor-pointer font-medium">
        Historique des contributions
      </summary>
      {open && <Contributions {...props} />}
    </details>
  );
}

export function Progress({
  amount,
  target,
  label,
}: {
  amount: bigint;
  target: bigint;
  label: string;
}) {
  const scaled = target > 0n ? (amount * 1000n) / target : 0n;
  const percent =
    Number(scaled > 1000n ? 1000n : scaled < 0n ? 0n : scaled) / 10;
  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-2 text-sm">
        <span>{label}</span>
        <strong>{percent.toLocaleString("fr-CA")} %</strong>
      </div>
      <progress
        className="block h-2 w-full accent-emerald-600"
        aria-label={label}
        value={percent}
        max={100}
      />
    </div>
  );
}
