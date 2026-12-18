import { useState } from "react";
import { DatabaseBackup } from "lucide-react";
import { Action, api, box, useData } from "@/lib/api";
import { privateFetch, lockTabs } from "@/lib/session";
import { Button } from "@/components/ui/button";
type State = {
  source: string;
  folder: string;
  hours: number;
  last?: string;
  error: boolean;
};
type Preview = {
  created: string;
  transactions: number;
  accounts: number;
  proof: string;
};
async function submit<T>(route: string, data: unknown): Promise<T> {
  const response = await privateFetch("/api/backups/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/vnd.fintrack+json" },
    body: JSON.stringify(data),
  });
  const value = await response.json();
  if (!response.ok)
    throw new Error(value.error?.message ?? "Opération impossible.");
  return value;
}
export function BackupPanel() {
  const { data, reload, loading } = useData<State>("backups");
  const [message, show] = useState("");
  const [preview, review] = useState<Preview>();
  const [file, pick] = useState<File>();
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [safety, finish] = useState("");
  if (!data) return loading;
  if (safety)
    return (
      <div className={box}>
        <h2>Restauration terminée</h2>
        <p className="break-all">
          Copie de secours · {data.folder} / {safety}
        </p>
        <p>Les sessions précédentes ont été révoquées.</p>
        <Button
          onClick={() => {
            lockTabs();
            location.reload();
          }}
        >
          Se reconnecter
        </Button>
      </div>
    );
  return (
    <section className={box + " print:hidden"} aria-label="Sauvegardes">
      <div>
        <h2 className="text-lg font-semibold">
          <DatabaseBackup className="mr-2 inline size-5 text-teal-600" />
          Sauvegarde et restauration
        </h2>
        <p className="text-sm text-muted-foreground">
          Base active · {data.source}
        </p>
      </div>
      <p className="text-sm">
        Les fichiers chiffrés sont enregistrés sur cet ordinateur. Copiez-les
        aussi sur un autre support privé.
      </p>
      <p className="break-all rounded-lg bg-muted p-3 font-mono text-sm">
        {data.folder}
      </p>
      <div className="space-y-2 text-sm">
        <p>
          Automatisation ·{" "}
          {data.hours ? "Toutes les " + data.hours + " h" : "Désactivée"}
        </p>
        {data.last && (
          <p className="break-all">Dernière copie automatique · {data.last}</p>
        )}
        {data.error && (
          <p role="alert">
            La dernière tentative a échoué. Vérifiez les droits et l’espace
            disque.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={reload}>
            Actualiser
          </Button>
          {!!data.hours && (
            <Action
              label="Arrêter les sauvegardes"
              save={() => api("backups", { op: "stop" })}
              done={() => {
                show("Automatisation arrêtée.");
                reload();
              }}
            />
          )}
        </div>
      </div>
      {message && (
        <p role="status" className="break-words text-sm">
          {message}
        </p>
      )}
      <details>
        <summary className="font-medium">Créer une sauvegarde</summary>
        <p className="my-3 text-sm">
          Conservez la phrase secrète séparément. Sans elle, le fichier est
          irrécupérable. Utilisez une phrase différente du mot de passe du
          compte.
        </p>
        <Action
          label="Sauvegarder maintenant"
          done={reload}
          save={async (v) => {
            show("");
            if (v.phrase !== v.repeat)
              throw new Error("Les deux phrases doivent être identiques.");
            const result = await api<{ name: string }>(
              "backups",
              v.hours
                ? { op: "auto", phrase: v.phrase, hours: Number(v.hours) }
                : { op: "create", phrase: v.phrase },
            );
            show("Fichier créé et vérifié · " + result.name);
          }}
        >
          <label>
            Fréquence
            <select name="hours">
              <option value="">Une seule fois</option>
              {[1, 6, 24].map((h) => (
                <option key={h} value={h}>
                  Maintenant puis toutes les {h} h
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-muted-foreground">
            L’automatisation continue après déconnexion tant que le serveur
            fonctionne. Réactivez-la à chaque redémarrage. Les anciennes copies
            sont conservées.
          </p>
          <label>
            Phrase secrète (16 caractères minimum)
            <input
              autoComplete="new-password"
              type="password"
              name="phrase"
              minLength={16}
              maxLength={256}
              required
            />
          </label>
          <label>
            Confirmer la phrase
            <input
              type="password"
              name="repeat"
              autoComplete="new-password"
              required
            />
          </label>
        </Action>
      </details>
      <details className="border-t pt-3">
        <summary className="font-medium">
          Vérifier ou restaurer un fichier
        </summary>
        <form
          className="action mt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file || busy) return;
            const fields = new FormData(e.currentTarget);
            wait(true);
            fail("");
            show("");
            try {
              if (file.size > 16 * 1024 * 1024)
                throw new Error("Le fichier dépasse 16 Mio.");
              const archive = await file.text();
              const body = { archive, phrase: fields.get("phrase") };
              if (!preview) review(await submit<Preview>("verify", body));
              else {
                const result = await submit<{ safety: string }>("restore", {
                  ...body,
                  proof: preview.proof,
                  password: fields.get("password"),
                  confirmation: fields.get("confirmation"),
                });
                finish(result.safety);
              }
            } catch (e) {
              fail(e instanceof Error ? e.message : "Échec de l’opération.");
            } finally {
              wait(false);
            }
          }}
        >
          <fieldset disabled={busy} className="grid min-w-0 gap-3">
            <label>
              Fichier .fintrack
              <input
                required
                type="file"
                accept=".fintrack"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  review(undefined);
                  fail("");
                }}
              />
            </label>
            <label>
              Phrase de la sauvegarde
              <input
                name="phrase"
                type="password"
                autoComplete="off"
                required
                maxLength={256}
                onChange={() => {
                  review(undefined);
                  fail("");
                }}
              />
            </label>
            {preview ? (
              <>
                <div role="status" className="rounded-lg bg-muted p-3 text-sm">
                  Archive vérifiée ·{" "}
                  {new Date(preview.created).toLocaleString("fr-CA")} ·{" "}
                  {preview.accounts} compte(s) · {preview.transactions}{" "}
                  opération(s)
                </div>
                <p className="text-sm font-medium text-destructive">
                  La restauration remplacera les données financières et les
                  préférences de {data.source}. Une copie de secours sera créée
                  avec la même phrase. Les sessions seront fermées.
                </p>
                <label>
                  Mot de passe actuel du compte
                  <input
                    name="password"
                    type="password"
                    required
                    autoComplete="current-password"
                  />
                </label>
                <label>
                  Tapez RESTAURER pour confirmer
                  <input
                    required
                    name="confirmation"
                    pattern="RESTAURER"
                    autoComplete="off"
                  />
                </label>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      review(undefined);
                      fail("");
                    }}
                  >
                    Annuler
                  </Button>
                  <Button type="submit" variant="destructive">
                    Restaurer les données
                  </Button>
                </div>
              </>
            ) : (
              <Button type="submit">Vérifier le fichier</Button>
            )}
            {busy && <p role="status">Traitement en cours…</p>}
            {error && (
              <p className="text-destructive" role="alert">
                {error}
              </p>
            )}
          </fieldset>
        </form>
      </details>
    </section>
  );
}
