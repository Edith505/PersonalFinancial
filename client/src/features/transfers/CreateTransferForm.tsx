import { MoneyInput } from "@/components/feedback/MoneyInput";
import { useConfirmation } from "@/components/feedback/useConfirmation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useData } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { parseMoney } from "@/lib/parse-money";
import { formatMoney } from "@/lib/format-money";
import {
  createTransfer,
  fetchTransferOptions,
  type Transfer,
  type TransferAccount,
} from "./transfers-api";

interface Props {
  initialSourceId?: string;
  onCreated: (transfer: Transfer) => void;
  onCancel: () => void;
}

const fieldClass =
  "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";
const dateFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});

function localNow() {
  const date = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function CreateTransferForm({ onCreated, onCancel, initialSourceId = "" }: Props) {
  const [accounts, setAccounts] = useState<TransferAccount[] | null>(null);
  const [sourceId, setSourceId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [amount, setAmount] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const lock = useRef(false);
  const { ask, modal } = useConfirmation();

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchTransferOptions(controller.signal);
        if (controller.signal.aborted) return;
        if(initialSourceId && !data.accounts.some(account=>account.id===initialSourceId)){
          setLoadError("Ce compte ne peut plus émettre de virement.");
          return;
        }
        setAccounts(data.accounts);
        const firstSource = data.accounts.find((item) =>
          data.accounts.some(
            (other) =>
              other.id !== item.id && other.currencyCode === item.currencyCode,
          ),
        );
        const id = initialSourceId || firstSource?.id || data.accounts[0]?.id || "";
        setSourceId(id);
        const currency = data.accounts.find(a=>a.id===id)?.currencyCode;
        setDestinationId(data.accounts.find(a=>a.id!==id && a.currencyCode===currency)?.id ?? "");
      } catch (cause) {
        if (!controller.signal.aborted)
          setLoadError(
            cause instanceof Error
              ? cause.message
              : "Impossible de charger le formulaire.",
          );
      }
    }
    void load();
    return () => controller.abort();
  }, [initialSourceId]);

  const source = accounts?.find((item) => item.id === sourceId);
  const destinations = accounts?.filter((item) => item.id !== sourceId) ?? [];
  const { data } = useData<{
    categories: { id: string; name: string; type: string }[];
  }>("transactions/options");
  const destination =
    destinations.find((item) => item.id === destinationId) ?? destinations[0];
  const earliestDate =
    source && destination
      ? new Date(
          Math.max(
            new Date(source.openingBalanceDate).getTime(),
            new Date(destination.openingBalanceDate).getTime(),
          ),
        )
      : null;

  let previewAmount: string | null = null;
  if (source && amount.trim()) {
    try {
      const parsed = parseMoney(amount, source.minorUnit);
      if (BigInt(parsed) > 0n)
        previewAmount = formatMoney(
          parsed,
          source.minorUnit,
          source.currencyCode,
        );
    } catch {
      // MoneyInput affiche le détail sous le champ.
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !source || !destination || !earliestDate) return;
    setError("");
    const form = new FormData(event.currentTarget);
    lock.current = true;
    try {
      const amountMinor = parseMoney(amount, source.minorUnit);
      if (BigInt(amountMinor) <= 0n)
        throw new Error("Le montant doit être strictement positif.");
      const date = new Date(String(form.get("date") ?? ""));
      if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now()) {
        throw new Error(
          "Choisissez une date et une heure valides, au plus tard maintenant.",
        );
      }
      if (date < earliestDate)
        throw new Error(
          "Le virement ne peut pas précéder le début du suivi des deux comptes.",
        );
      const description = String(form.get("description") ?? "").trim();
      const exchange = source.currencyCode !== destination.currencyCode;
      const received = exchange
        ? parseMoney(String(form.get("received")), destination.minorUnit)
        : amountMinor;
      const fee = form.get("fee")
        ? parseMoney(String(form.get("fee")), source.minorUnit)
        : "0";
      const category = String(form.get("category") ?? "");
      if (BigInt(received) <= 0n)
        throw new Error("Le montant reçu doit être positif.");
      if (BigInt(fee) > 0n && !category)
        throw new Error("Choisissez la catégorie des frais.");
      const total = String(BigInt(amountMinor) + BigInt(fee));
      const accepted = await ask({
        title: "Vérifier le virement",
        details: [
          "Débit total de " +
            formatMoney(total, source.minorUnit, source.currencyCode) +
            " sur " +
            source.name,
          "Crédit de " +
            formatMoney(
              received,
              destination.minorUnit,
              destination.currencyCode,
            ) +
            " sur " +
            destination.name,
          "Frais inclus dans le débit · " +
            formatMoney(fee, source.minorUnit, source.currencyCode),
          date.toLocaleString("fr-CA"),
          ...(description ? [description] : []),
          "FinTrack enregistre ce mouvement sans envoyer d’ordre bancaire.",
        ],
      });
      if (!accepted) return;
      setSubmitting(true);
      const transfer = await createTransfer({
        sourceAccountId: source.id,
        destinationAccountId: destination.id,
        amountMinor,
        ...(exchange ? { destinationAmountMinor: received } : {}),
        ...(BigInt(fee) > 0n ? { feeMinor: fee, feeCategoryId: category } : {}),
        transferDate: date.toISOString(),
        ...(description ? { description } : {}),
      });
      onCreated(transfer);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Impossible d’enregistrer le virement.",
      );
    } finally {
      lock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <section
      id="create-transfer-panel"
      aria-labelledby="create-transfer-title"
      className="rounded-2xl border bg-card p-6 text-card-foreground"
    >
      <h2 id="create-transfer-title" className="text-xl font-semibold">
        Nouveau virement
      </h2>
      <p>
        Enregistrez le montant envoyé hors frais et, en cas de conversion, le
        montant réellement reçu.
      </p>
      {!accounts ? (
        <>
          {loadError ? (
            <p role="alert" className="mt-4 text-destructive">
              {loadError} Fermez puis rouvrez le formulaire pour réessayer.
            </p>
          ) : (
            <p role="status" className="mt-4 text-muted-foreground">
              Chargement des comptes…
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            className="mt-4"
          >
            Fermer
          </Button>
        </>
      ) : accounts.length < 2 ? (
        <div className="mt-4 space-y-3">
          <p>
            Deux comptes actifs sont nécessaires. Vous pouvez les gérer depuis
            la{" "}
            <Link to="/accounts" className="underline">
              page Comptes
            </Link>
            .
          </p>
          <Button type="button" variant="outline" onClick={onCancel}>
            Fermer
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5" aria-busy={submitting}>
          {modal}
          <fieldset disabled={submitting} className="space-y-4">
            <legend className="sr-only">Informations du virement</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Compte à débiter
                <select
                  value={sourceId}
                  disabled={!!initialSourceId}
                  required
                  onChange={(event) => {
                    setSourceId(event.target.value);
                    setDestinationId("");
                    setAmount("");
                    setError("");
                  }}
                  className={fieldClass}
                >
                  {accounts.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.currencyCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Compte à créditer
                <select
                  value={destination?.id ?? ""}
                  required
                  disabled={destinations.length === 0}
                  onChange={(event) => {
                    setDestinationId(event.target.value);
                    setError("");
                  }}
                  className={fieldClass}
                >
                  {destinations.length === 0 && (
                    <option value="">Aucun compte de même devise</option>
                  )}
                  {destinations.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} ({item.currencyCode})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Montant ({source?.currencyCode})
                <MoneyInput
                  minorUnit={source?.minorUnit}
                  name="amount"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  type="text"
                  inputMode="decimal"
                  required
                  maxLength={30}
                  placeholder="Ex. 50,00"
                  className={fieldClass}
                />
              </label>
              {destination &&
                destination.currencyCode !== source?.currencyCode && (
                  <label>
                    Montant reçu ({destination.currencyCode})
                    <MoneyInput
                      minorUnit={destination.minorUnit}
                      required
                      key={sourceId + destination.id}
                      className={fieldClass}
                      inputMode="decimal"
                      name="received"
                    />
                  </label>
                )}
              <label>
                Frais supplémentaires ({source?.currencyCode}, facultatifs)
                <MoneyInput
                  minorUnit={source?.minorUnit}
                  key={sourceId}
                  className={fieldClass}
                  inputMode="decimal"
                  name="fee"
                />
              </label>
              <label>
                Catégorie des frais
                <select className={fieldClass} name="category">
                  <option value="">Sans frais</option>
                  {data?.categories
                    .filter((c) => c.type === "EXPENSE")
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="text-sm font-medium">
                Date et heure locales
                <input
                  name="date"
                  type="datetime-local"
                  required
                  defaultValue={localNow()}
                  className={fieldClass}
                />
              </label>
              <label className="text-sm font-medium sm:col-span-2">
                Description (facultatif)
                <input
                  name="description"
                  maxLength={250}
                  placeholder="Ex. Mise de côté pour les vacances"
                  className={fieldClass}
                />
              </label>
            </div>
            {earliestDate && (
              <p className="text-sm text-muted-foreground">
                Date minimale pour ces deux comptes :{" "}
                {dateFormatter.format(earliestDate)}.
              </p>
            )}
            {!destination && (
              <p role="status" className="text-sm text-muted-foreground">
                Choisissez un autre compte source ou ajoutez un compte de même
                devise dans la page Comptes.
              </p>
            )}
            {previewAmount && source && destination && (
              <div
                className="space-y-1 rounded-xl bg-muted/50 p-4 text-sm"
                aria-label="Résumé du virement"
              >
                <p>
                  <strong>{source.name}</strong> : débit de {previewAmount}.
                </p>
                <p>Seuls les frais supplémentaires comptent comme dépense.</p>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" disabled={submitting || !destination}>
                {submitting ? "Enregistrement…" : "Enregistrer le virement"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={onCancel}
              >
                Annuler
              </Button>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
