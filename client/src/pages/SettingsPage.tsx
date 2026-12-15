import { Link } from "react-router";
import { Action, api, box, useData } from "@/lib/api";

export function SettingsPage() {
  const { data, loading } = useData<{
    displayName: string;
    email: string | null;
    setting: {
      defaultCurrencyCode: string;
      defaultFinancialProfileId: string | null;
    } | null;
    profiles: { id: string; name: string }[];
    currencies: { code: string }[];
  }>("settings");
  if (!data) return loading;
  return (
    <section className="space-y-6 max-w-2xl">
      <h1 className="text-3xl font-semibold">Paramètres</h1>
      <div className={box}>
        <Action
          done={() => location.reload()}
          save={(v) =>
            api(
              "settings",
              {
                ...v,
                email: v.email || null,
                defaultFinancialProfileId: v.defaultFinancialProfileId || null,
              },
              "PATCH",
            )
          }
        >
          <label>
            Nom affiché
            <input
              name="displayName"
              required
              maxLength={100}
              defaultValue={data.displayName}
            />
          </label>
          <label>
            Courriel facultatif
            <input type="email" name="email" defaultValue={data.email ?? ""} />
          </label>
          <label>
            Devise par défaut
            <select
              name="defaultCurrencyCode"
              defaultValue={data.setting?.defaultCurrencyCode}
            >
              {data.currencies.map((c) => (
                <option key={c.code}>{c.code}</option>
              ))}
            </select>
          </label>
          <label>
            Profil par défaut
            <select
              name="defaultFinancialProfileId"
              defaultValue={data.setting?.defaultFinancialProfileId ?? ""}
            >
              <option value="">Aucun</option>
              {data.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        </Action>
      </div>
      <p>Pour changer de thème, utilisez le bouton en haut de la page.</p>
      <nav className="flex flex-wrap gap-4 underline">
        <Link to="/profiles">Profils</Link>
        <Link to="/categories">Catégories</Link>
        <Link to="/accounts">Comptes</Link>
        <Link to="/cards">Cartes</Link>
      </nav>
    </section>
  );
}
