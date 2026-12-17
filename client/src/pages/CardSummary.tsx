import { Link } from "react-router";
import { CardPayment } from "@/features/cards/CardPayment";
import { cycleDate, frequencyLabels } from "@/features/cards/cycle";
import { notify } from "@/lib/notify";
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
  const scheduled =
    plan.data?.schedules.filter((s) => s.paymentCardId === card.id) ?? [];
  const limit = a.limit?.padStart(a.unit + 1, "0");
  return (
    <div className="px-6 pb-5 space-y-3">
      {a.type === "CREDIT" && card.type === "CREDIT" ? (
        <>
          <div className="space-y-2 rounded-xl bg-indigo-50 p-4 dark:bg-indigo-400/10">
            <p className="text-xs font-medium">Solde dû</p>
            <strong className="block text-xl tabular-nums">{money(due)}</strong>
            {BigInt(a.balance) > 0n && (
              <p>Solde créditeur · {money(a.balance)}</p>
            )}
            {!a.limit && <p>Limite de crédit à configurer.</p>}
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
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              Prochaine clôture
              <strong className="block">{cycleDate(a.nextClosing)}</strong>
            </div>
            <div>
              Paiement du crédit
              <strong className="block">{cycleDate(a.nextPayment)}</strong>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Dates indicatives en UTC selon les jours configurés. Le solde dû
            regroupe toutes les cartes du compte.
          </p>
          {due > 0n && a.active && plan.data && (
            <CardPayment
              cardId={card.id}
              destination={a}
              accounts={plan.data.accounts}
              done={plan.reload}
            />
          )}
          <details>
            <summary>Conditions du compte de crédit</summary>
            <Action
              done={() => {
                notify("Conditions de crédit mises à jour.");
                plan.reload();
              }}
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
        <div className="space-y-1 rounded-xl bg-muted p-4 text-sm">
          <p>
            {card.type === "PREPAID"
              ? "Solde du compte prépayé"
              : card.type === "DEBIT"
                ? "Solde du compte débité"
                : "Solde du compte associé"}
          </p>
          <strong className="text-xl tabular-nums">{money(a.balance)}</strong>
          {card.type === "PREPAID" && (
            <p>Le solde reflète l’ensemble des mouvements du compte associé.</p>
          )}
          {card.type === "CREDIT" && (
            <p>
              Cette carte existante est associée à un compte qui ne gère pas le
              crédit.
            </p>
          )}
        </div>
      )}
      <nav className="flex flex-wrap gap-4 text-sm underline">
        <Link to={"/transactions?accountId=" + encodeURIComponent(a.id)}>
          Historique du compte
        </Link>
        <Link to={"/transfers?accountId=" + encodeURIComponent(a.id)}>
          Virements du compte
        </Link>
      </nav>
      <section className="space-y-2 border-t pt-4 text-sm">
        <h3 className="font-semibold">Paiements planifiés sur la carte</h3>
        {scheduled.length === 0 && (
          <p className="text-muted-foreground">Aucun paiement planifié.</p>
        )}
        {scheduled.map((s) => (
          <div
            key={s.id}
            className="flex flex-wrap justify-between gap-2 rounded-xl bg-muted/60 p-3"
          >
            <div>
              <strong>{s.description}</strong>
              <p>
                {cycleDate(s.nextDueDate)} ·{" "}
                {frequencyLabels[s.frequency] ?? s.frequency}
              </p>
            </div>
            <span className="font-semibold tabular-nums">
              {money(s.amountMinor)}
            </span>
          </div>
        ))}
        <Link to="/schedule" className="inline-block underline">
          Gérer les échéances
        </Link>
      </section>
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
