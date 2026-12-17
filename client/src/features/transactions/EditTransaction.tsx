import { MoneyInput } from "@/components/feedback/MoneyInput";
import { Action, api } from "@/lib/api";
import { parseMoney } from "@/lib/parse-money";
import type { Transaction } from "./transactions-api";

export function EditTransaction({
  item,
  done,
}: {
  item: Transaction;
  done: () => void;
}) {
  if (
    item.linked ||
    item.status === "CANCELLED" ||
    item.type === "ADJUSTMENT" ||
    !item.category
  )
    return null;
  const raw = item.amountMinor.padStart(item.minorUnit + 1, "0");
  const amount = item.minorUnit
    ? raw.slice(0, -item.minorUnit) + "," + raw.slice(-item.minorUnit)
    : raw;
  return (
    <details className="mt-4">
      <summary className="font-medium">Modifier la transaction</summary>
      <Action
        done={done}
        save={(v) =>
          api(
            "transactions/" + item.id,
            {
              accountId: item.account.id,
              financialProfileId: item.financialProfile.id,
              categoryId: item.category?.id,
              paymentCardId: item.paymentCard?.id,
              projectId: item.projectId ?? undefined,
              type: item.type,
              description: v.description,
              merchant: v.merchant.trim() || undefined,
              amountMinor: parseMoney(v.amount, item.minorUnit),
              transactionDate: item.transactionDate,
              status: v.status ?? "POSTED",
            },
            "PUT",
          )
        }
      >
        <label>
          Description
          <input
            name="description"
            defaultValue={item.description}
            maxLength={250}
            required
          />
        </label>
        <label>
          Tiers
          <input
            name="merchant"
            defaultValue={item.merchant ?? ""}
            maxLength={120}
          />
        </label>
        <label>
          Montant en {item.currencyCode}
          <MoneyInput
            minorUnit={item.minorUnit}
            name="amount"
            inputMode="decimal"
            defaultValue={amount}
            required
          />
        </label>
        {item.status === "PENDING" && (
          <label>
            Statut
            <select name="status" defaultValue="PENDING">
              <option value="PENDING">En attente</option>
              <option value="POSTED">Comptabiliser</option>
            </select>
          </label>
        )}
      </Action>
    </details>
  );
}
