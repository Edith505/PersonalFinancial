import { Action, api } from "@/lib/api";
import { notify } from "@/lib/notify";
import type { Category } from "./categories-api";

export function SubCategories({
  category,
  refresh,
}: {
  category: Category;
  refresh: () => void;
}) {
  const path =
    "categories/" + encodeURIComponent(category.id) + "/subcategories";
  function done() {
    notify("Sous-catégories mises à jour.");
    refresh();
  }
  return (
    <details className="mt-4 border-t pt-4 text-sm">
      <summary className="font-medium">
        Sous-catégories ({category.subCategories.length})
      </summary>
      <ul className="my-3 divide-y">
        {category.subCategories.map((item) => (
          <li key={item.id} className="py-2">
            {category.isActive ? (
              <details>
                <summary>
                  {item.name}
                  {!item.isActive && " · Inactive"}
                </summary>
                <Action
                  done={done}
                  save={(v) =>
                    api(
                      path + "/" + encodeURIComponent(item.id),
                      { name: v.name, isActive: !!v.active },
                      "PATCH",
                    )
                  }
                >
                  <label>
                    Nom
                    <input
                      name="name"
                      required
                      maxLength={100}
                      defaultValue={item.name}
                    />
                  </label>
                  <label>
                    <input
                      name="active"
                      type="checkbox"
                      defaultChecked={item.isActive}
                    />{" "}
                    Active
                  </label>
                </Action>
              </details>
            ) : (
              item.name
            )}
          </li>
        ))}
      </ul>
      {category.isActive && (
        <Action
          label="Ajouter"
          done={done}
          save={(v) => api(path, { name: v.name })}
        >
          <label>
            Nouvelle sous-catégorie
            <input name="name" required maxLength={100} />
          </label>
        </Action>
      )}
    </details>
  );
}
