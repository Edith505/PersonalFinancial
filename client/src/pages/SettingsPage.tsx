import {BackupPanel} from "@/features/backups/BackupPanel";
import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { Link } from "react-router";
import { AuthForm } from "@/features/auth/AuthGate";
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
      <h1 className="flex items-center gap-3 text-3xl font-semibold"><ModuleIcon path="/settings" className="size-7 print:hidden" />Paramètres</h1>
      <div className={box}>
        <Action
          done={() => location.reload()}
          save={(v) =>
            api(
              "settings",
              {
                ...v,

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
            Courriel de connexion
            <input type="email" readOnly value={data.email ?? ""} />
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
      <div className={box}>
        <h2 className="text-lg font-semibold">Sécurité du compte</h2>
        <p className="my-3 text-sm">Modifier le mot de passe ferme toutes vos sessions.</p>
        <AuthForm mode="password" />
      </div>
      <BackupPanel/>
      <nav className="flex flex-wrap gap-4 underline">
        <Link to="/profiles"><ModuleIcon path="/profiles" className="mr-2 inline-block size-4 align-text-bottom" />Profils</Link>
        <Link to="/categories"><ModuleIcon path="/categories" className="mr-2 inline-block size-4 align-text-bottom" />Catégories</Link>
        <Link to="/accounts"><ModuleIcon path="/accounts" className="mr-2 inline-block size-4 align-text-bottom" />Comptes</Link>
        <Link to="/cards"><ModuleIcon path="/cards" className="mr-2 inline-block size-4 align-text-bottom" />Cartes</Link>
      </nav>
    </section>
  );
}
