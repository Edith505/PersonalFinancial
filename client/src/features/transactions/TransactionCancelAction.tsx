import { Menu } from "@base-ui/react/menu";
import { Ellipsis, Pencil, Ban, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConfirmation } from "@/components/feedback/useConfirmation";
import { formatMoney } from "@/lib/format-money";
import { EditTransaction } from "./EditTransaction";
import { cancelTransaction, type Transaction } from "./transactions-api";

interface Props {
  transaction: Transaction;
  onChanged: (cancelled: boolean) => void;
}

const itemClass =
  "flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm outline-none data-highlighted:bg-muted";

export function TransactionActions({ transaction: t, onChanged }: Props) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const title = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const { ask, modal } = useConfirmation();
  if (t.linked || t.status === "CANCELLED" || t.type === "ADJUSTMENT")
    return null;

  async function cancel() {
    if (lock.current) return;
    lock.current = true;
    setError("");
    try {
      const amount = formatMoney(t.amountMinor, t.minorUnit, t.currencyCode);
      const impact =
        t.status === "PENDING"
          ? "Cette opération en attente n’a pas modifié le solde."
          : "Le solde " +
            (t.type === "EXPENSE" ? "augmentera" : "diminuera") +
            " de " +
            amount +
            ".";
      if (
        !(await ask({
          title: "Annuler cette transaction ?",
          destructive: true,
          details: [
            t.description,
            t.account.name + " · " + amount,
            impact,
            "L’historique sera conservé. Aucun remboursement bancaire ne sera effectué.",
          ],
        }))
      )
        return;
      setBusy(true);
      const result = await cancelTransaction(t.id);
      if (result.status !== "CANCELLED")
        throw new Error("Annulation non confirmée. Actualisez la liste.");
      onChanged(true);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Impossible d’annuler la transaction.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
      {error && (
        <p role="alert" className="mr-auto text-sm text-destructive">
          {error}
        </p>
      )}
      {busy && <p role="status">Annulation en cours…</p>}
      <Menu.Root>
        <Menu.Trigger
          ref={trigger}
          disabled={busy}
          aria-label={"Actions pour " + t.description}
          className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium hover:bg-muted data-popup-open:bg-muted"
        >
          Actions <Ellipsis size={18} aria-hidden />
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="end" sideOffset={5} className="z-40">
            <Menu.Popup className="min-w-52 rounded-xl border bg-popover p-1 text-popover-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in">
              {t.category && (
                <Menu.Item
                  className={itemClass}
                  onClick={() => {
                    setError("");
                    setEditing(true);
                  }}
                >
                  <Pencil size={16} aria-hidden />
                  Modifier
                </Menu.Item>
              )}
              <Menu.Item
                className={itemClass + " text-destructive"}
                onClick={cancel}
              >
                <Ban size={16} aria-hidden />
                Annuler la transaction
              </Menu.Item>
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
      {modal}
      {editing && (
        <dialog
          ref={(node) => {
            if (node && !node.open) node.showModal();
          }}
          aria-labelledby={title}
          onCancel={(e) => {
            if (e.currentTarget.querySelector("[aria-busy=true]"))
              e.preventDefault();
          }}
          onClose={() => {
            setEditing(false);
            trigger.current?.focus();
          }}
          className="group m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-3xl border bg-card p-6 text-card-foreground shadow-xl backdrop:bg-slate-950/50 motion-safe:animate-in motion-safe:fade-in"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={title}>Modifier la transaction</h2>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Fermer la modification"
              className="group-has-[[aria-busy=true]]:hidden"
              onClick={(e) => {
                const d = e.currentTarget.closest("dialog");
                if (!d?.querySelector("[aria-busy=true]")) d?.close();
              }}
            >
              <X aria-hidden />
            </Button>
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {t.account.name} · {t.category?.name}
          </p>
          <EditTransaction
            item={t}
            done={() => {
              setEditing(false);
              onChanged(false);
            }}
          />
        </dialog>
      )}
    </div>
  );
}
