import { useState } from "react";
import type { PaymentCard } from "@/features/cards/cards-api";
import { Action, api, useData } from "@/lib/api";
import type { Plan } from "./PlanningPage";
import { formatMoney } from "@/lib/format-money";
import { parseMoney } from "@/lib/parse-money";
import { ReportsPage } from "./ReportsPage";
export function CardSummary({
  card,
  plan,
}: {
  card: PaymentCard;
  plan: ReturnType<typeof useData<Plan>>;
}) {
  const [open, toggle] = useState(false);
  const a = plan.data?.accounts.find((x) => x.id === card.linkedAccount.id);
  if (!a)
    return (
      <div className="p-5">
        {plan.data ? "Compte indisponible" : plan.loading}
      </div>
    );
  const money = (n: bigint | string) => formatMoney(String(n), a.unit, a.code);
  const due = BigInt(a.balance) < 0n ? -BigInt(a.balance) : 0n;
  const limit = a.limit?.padStart(a.unit + 1, "0");
  return (
    <div className="px-6 pb-5 space-y-3">
      {a.type === "CREDIT" ? (
        <>
          <div className="space-y-2 rounded-xl bg-indigo-50 p-4 dark:bg-indigo-400/10">
            <p className="text-xs font-medium">Solde dû</p>
            <strong className="block text-xl tabular-nums">{money(due)}</strong>
            {a.limit && BigInt(a.limit) > 0n && (
              <>
                <progress
                  aria-label="Crédit utilisé"
                  className="block h-2 w-full overflow-hidden rounded-full"
                  value={Number(due)}
                  max={Number(a.limit)}
                />
                <p className="text-sm">
                  {due > BigInt(a.limit)
                    ? "Dépassement de " + money(due - BigInt(a.limit))
                    : "Disponible " + money(BigInt(a.limit) - due)}{" "}
                  · Limite {money(a.limit)}
                </p>
              </>
            )}
          </div>
          {(a.closing || a.due) && (
            <p className="text-sm">
              {[
                a.closing && "Clôture le " + a.closing,
                a.due && "Échéance le " + a.due,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <details>
            <summary>Conditions du compte de crédit</summary>
            <Action
              done={plan.reload}
              save={(v) =>
                api(
                  "credit/" + a.id,
                  {
                    creditLimitMinor: v.limit
                      ? parseMoney(v.limit, a.unit)
                      : null,
                    statementClosingDay: Number(v.closing) || null,
                    paymentDueDay: Number(v.due) || null,
                  },
                  "PATCH",
                )
              }
            >
              <label>
                Limite partagée ({a.code})
                <input
                  name="limit"
                  defaultValue={
                    limit && a.unit
                      ? limit.slice(0, -a.unit) + "." + limit.slice(-a.unit)
                      : limit
                  }
                />
              </label>
              <label>
                Jour de clôture
                <input
                  type="number"
                  name="closing"
                  min="1"
                  max="31"
                  defaultValue={a.closing ?? ""}
                />
              </label>
              <label>
                Jour de paiement
                <input
                  type="number"
                  name="due"
                  min="1"
                  max="31"
                  defaultValue={a.due ?? ""}
                />
              </label>
            </Action>
          </details>
        </>
      ) : (
        <strong>Solde du compte {money(a.balance)}</strong>
      )}
      {plan.data?.schedules
        .filter((s) => s.paymentCardId === card.id)
        .map((s) => (
          <p key={s.id}>
            {s.nextDueDate} · {s.description} · {money(s.amountMinor)}
          </p>
        ))}
      <button className="underline" onClick={() => toggle(!open)}>
        {open ? "Fermer" : "Détail mensuel"}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 overflow-auto bg-background p-6">
          <button className="mb-4 underline" onClick={() => toggle(false)}>
            Retour aux cartes
          </button>
          <h2>
            {card.nickname} · •••• {card.last4}
          </h2>
          <ReportsPage path="/reports" card={card.id} code={a.code} />
        </div>
      )}
    </div>
  );
}
