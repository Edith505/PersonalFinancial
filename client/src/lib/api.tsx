import {
  useConfirmation,
  type Confirmation,
} from "@/components/feedback/useConfirmation";
import { privateFetch } from "@/lib/session";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
export async function api<T>(
  path: string,
  body?: unknown,
  method = "POST",
): Promise<T> {
  const r = await privateFetch(
    "/api/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message ?? "Opération impossible.");
  return data;
}
export function useData<T>(path: string, refresh?: string) {
  const [result, setResult] = useState<{
    path: string;
    attempt: number;
    data?: T;
    error?: string;
  }>();
  const [attempt, bump] = useState(0);
  const current =
    result?.path === path && result.attempt === attempt ? result : undefined;
  const data = current?.data;
  const error = current?.error;
  useEffect(() => {
    let live = true;
    api<T>(path)
      .then((data) => {
        if (live) setResult({ path, attempt, data });
      })
      .catch((e) => {
        if (live) setResult({ path, attempt, error: e.message });
      });
    return () => {
      live = false;
    };
  }, [path, attempt, refresh]);
  const reload = () => bump((x) => x + 1);
  return {
    data,
    reload,
    loading: error ? (
      <div role="alert">
        {error} <Button onClick={reload}>Réessayer</Button>
      </div>
    ) : (
      <p role="status">Chargement…</p>
    ),
  };
}
export const box = "rounded-2xl border bg-card p-5 shadow-sm space-y-4 min-w-0";
export type Values = Record<string, string>;
export function Action({
  children,
  save,
  label = "Enregistrer",
  confirmation,
  done,
}: {
  children?: ReactNode;
  save: (v: Values) => Promise<unknown>;
  label?: string;
  confirmation?: Confirmation;
  done: () => void;
}) {
  const { ask, modal } = useConfirmation();
  const [error, fail] = useState(""),
    [busy, set] = useState(false),
    lock = useRef(false);
  return (
    <form
      className="action"
      aria-busy={busy}
      onSubmit={async (e) => {
        e.preventDefault();
        if (lock.current) return;
        lock.current = true;
        fail("");
        const values = Object.fromEntries(
          new FormData(e.currentTarget),
        ) as Values;
        try {
          if (confirmation && !(await ask(confirmation))) return;
          set(true);
          await save(values);
          done();
        } catch (e) {
          fail(
            e instanceof Error
              ? e.message
              : "Vérifiez la liste avant de réessayer.",
          );
        } finally {
          set(false);
          lock.current = false;
        }
      }}
    >
      {modal}
      <fieldset disabled={busy} className="grid gap-3 min-w-0">
        {children}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        <Button type="submit" disabled={busy} className="justify-self-start">
          {busy ? "Enregistrement…" : label}
        </Button>
      </fieldset>
    </form>
  );
}
export function EditInfo({
  kind,
  item,
  done,
}: {
  kind: "profiles" | "categories";
  item: {
    id: string;
    name: string;
    isActive: boolean;
    description?: string | null;
  };
  done: () => void;
}) {
  const [open, toggle] = useState(false);
  return (
    <div className="mt-4 space-y-3">
      <Button variant="outline" onClick={() => toggle(!open)}>
        {open ? "Annuler" : "Modifier"}
      </Button>
      {open && (
        <Action
          done={done}
          save={(v) =>
            api(
              kind + "/" + item.id,
              {
                name: v.name,
                isActive: !!v.active,
                ...(kind === "profiles"
                  ? { description: v.description.trim() || null }
                  : {}),
              },
              "PATCH",
            )
          }
        >
          <label>
            Nom
            <input
              required
              maxLength={100}
              name="name"
              defaultValue={item.name}
            />
          </label>
          {kind === "profiles" && (
            <label>
              Description
              <textarea
                name="description"
                maxLength={1000}
                defaultValue={item.description ?? ""}
              />
            </label>
          )}
          <label>
            <input
              type="checkbox"
              name="active"
              defaultChecked={item.isActive}
            />{" "}
            Actif
          </label>
        </Action>
      )}
    </div>
  );
}
