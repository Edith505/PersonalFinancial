import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { MoneyInput } from "@/components/feedback/MoneyInput";
import { useConfirmation } from "@/components/feedback/useConfirmation";
import { api } from "@/lib/api";
import { notify } from "@/lib/notify";
import { parseMoney } from "@/lib/parse-money";
import { formatMoney } from "@/lib/format-money";
import type { Plan } from "@/pages/PlanningPage";

type Props = {
  cardId: string;
  destination: Plan["accounts"][number];
  accounts: Plan["accounts"];
  done: () => void;
};

export function CardPayment({ cardId, destination, accounts, done }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const { ask, modal } = useConfirmation();
  const sources = accounts.filter(
    (a) =>
      a.active &&
      a.id !== destination.id &&
      a.code === destination.code &&
      !["CREDIT", "LIABILITY"].includes(a.type),
  );
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setError("");
    try {
      const form = new FormData(event.currentTarget);
      const source = sources.find((a) => a.id === form.get("source"));
      if (!source) throw Error("Sélectionnez un compte source.");
      const amount = parseMoney(String(form.get("amount")), destination.unit);
      if (BigInt(amount) <= 0n || BigInt(amount) > -BigInt(destination.balance))
        throw Error(
          "Le montant doit être positif et ne peut pas dépasser le solde dû.",
        );
      const accepted = await ask({
        title: "Enregistrer le remboursement ?",
        details: [
          formatMoney(amount, destination.unit, destination.code),
          source.name + " → " + destination.name,
          "Ce virement réduit le solde dû sans créer de nouvelle dépense. Aucun ordre bancaire ne sera envoyé.",
        ],
      });
      if (!accepted) return;
      setBusy(true);
      await api("planning", {
        op: "repayCard",
        id: cardId,
        accountId: source.id,
        amount,
      });
      notify("Remboursement enregistré dans les virements.");
      done();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Vérifiez l’historique avant de réessayer.",
      );
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  return (
    <details className="rounded-xl border p-4 text-sm">
      <summary className="font-semibold">Enregistrer un remboursement</summary>
      {!sources.length ? (
        <p className="mt-3">
          Un autre compte actif en {destination.code} est nécessaire.
        </p>
      ) : (
        <form onSubmit={submit} className="action mt-4" aria-busy={busy}>
          {modal}
          <fieldset disabled={busy} className="grid gap-3">
            <label>
              Compte à débiter
              <select name="source" required defaultValue="">
                <option value="">Choisir un compte</option>
                {sources.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.profile}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Montant remboursé ({destination.code})
              <MoneyInput name="amount" minorUnit={destination.unit} required />
            </label>
            {error && (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            )}
            <Button type="submit">
              {busy ? "Enregistrement…" : "Vérifier le remboursement"}
            </Button>
          </fieldset>
        </form>
      )}
    </details>
  );
}
