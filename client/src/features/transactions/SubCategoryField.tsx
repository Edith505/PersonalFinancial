import type { TransactionOptions } from "./transactions-api";

export function SubCategoryField({
  category,
  initial,
  fieldClass,
}: {
  category?: TransactionOptions["categories"][number];
  initial?: string;
  fieldClass?: string;
}) {
  const items = category?.subCategories ?? [];
  if (!items.length && !initial) return null;
  const missing = initial && !items.some((s) => s.id === initial);
  return (
    <label className="text-sm font-medium">
      Sous-catégorie
      <select
        key={category?.id}
        name="subCategory"
        className={fieldClass}
        defaultValue={initial ?? ""}
      >
        {missing && (
          <option value={initial} disabled>
            Inactive, choisissez une autre option
          </option>
        )}
        <option value="">Sans sous-catégorie</option>
        {items.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}
