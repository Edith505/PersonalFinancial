import { useState } from "react";
import { SubCategoryField } from "./SubCategoryField";
import type { TransactionOptions } from "./transactions-api";
import { MoneyInput } from "@/components/feedback/MoneyInput";
import { Action, api, useData } from "@/lib/api";
import { parseMoney } from "@/lib/parse-money";
import type { Transaction } from "./transactions-api";

export function EditTransaction({
  item,
  done,
}: {
  item: Transaction;
  done: () => void;
}) {
  const { data, loading } = useData<TransactionOptions>("transactions/options");
  const [category, setCategory] = useState(item.category?.id ?? "");
  const [profile, setProfile] = useState(item.financialProfile.id);
  const [project, setProject] = useState(item.projectId ?? "");
  const [card, setCard] = useState(item.paymentCard?.id ?? "");
  if (!data) return loading;
  const projects = data.projects.filter(
    (p) =>
      p.currencyCode === item.currencyCode &&
      (!p.financialProfileId || p.financialProfileId === profile),
  );
  const cards =
    data.accounts.find((a) => a.id === item.account.id)?.paymentCards ?? [];
  const categories = data.categories.filter((c) => c.type === item.type);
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
    <div className="mt-4">
      <Action
        done={done}
        save={(v) =>
          api(
            "transactions/" + item.id,
            {
              accountId: item.account.id,
              financialProfileId: profile,
              categoryId: category,
              subCategoryId: v.subCategory || undefined,
              paymentCardId: card || undefined,
              projectId: project || undefined,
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
          Catégorie
          <select
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {!categories.some((c) => c.id === category) && (
              <option value={category} disabled>
                Choisir une catégorie active
              </option>
            )}
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <SubCategoryField
          category={categories.find((c) => c.id === category)}
          initial={
            category === item.category.id ? item.subCategory?.id : undefined
          }
        />
        <label>
          Profil concerné
          <select
            required
            value={profile}
            onChange={(e) => setProfile(e.target.value)}
          >
            {!data.profiles.some((p) => p.id === profile) && (
              <option disabled value={profile}>
                Profil inactif
              </option>
            )}
            {data.profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {item.type === "EXPENSE" && (
          <>
            <label>
              Carte
              <select value={card} onChange={(e) => setCard(e.target.value)}>
                <option value="">Sans carte</option>
                {card && !cards.some((c) => c.id === card) && (
                  <option disabled value={card}>
                    Carte inactive, sélection à modifier
                  </option>
                )}
                {cards.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nickname} · •••• {c.last4}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Projet
              <select
                value={project}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">Sans projet</option>
                {project && !projects.some((p) => p.id === project) && (
                  <option disabled value={project}>
                    Projet incompatible, sélection à modifier
                  </option>
                )}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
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
    </div>
  );
}
