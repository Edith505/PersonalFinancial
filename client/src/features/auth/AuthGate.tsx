import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, LogOut, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { activity, locked, lockTabs, privateFetch } from "@/lib/session";

const field =
  "mt-1.5 block w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 text-base font-normal focus:border-blue-600 focus:outline-2 focus:outline-blue-500 dark:border-slate-600";
const unavailable = "Serveur indisponible. Vérifiez la connexion et réessayez.";

export function Logout() {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      const r = await fetch("/api/auth/logout", { method: "POST" });
      if (!r.ok) throw Error();
      lockTabs();
    } catch {
      window.alert("Déconnexion non confirmée. " + unavailable);
      setBusy(false);
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      title="Se déconnecter"
      aria-label="Se déconnecter"
      disabled={busy}
      onClick={logout}
    >
      <LogOut aria-hidden />
    </Button>
  );
}

function Secret({
  name,
  label,
  current = false,
}: {
  name: string;
  label: string;
  current?: boolean;
}) {
  const [show, toggle] = useState(false);
  return (
    <div>
      <label htmlFor={name}>{label}</label>
      <div className="relative">
        <input
          className={field + " pr-12"}
          id={name}
          name={name}
          type={show ? "text" : "password"}
          autoComplete={current ? "current-password" : "new-password"}
          required
          maxLength={256}
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 px-3 text-slate-500 dark:text-slate-300"
          onClick={() => toggle(!show)}
          aria-label={(show ? "Masquer" : "Afficher") + " le champ " + label}
        >
          {show ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
    </div>
  );
}

export function AuthForm({
  mode,
}: {
  mode: "register" | "login" | "password";
}) {
  const setup = mode === "register",
    change = mode === "password";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    if (mode !== "login") {
      const length = Array.from(String(data.get("password"))).length;
      if (length < 15 || length > 128)
        return setError("Utilisez entre 15 et 128 caractères.");
      if (data.get("password") !== data.get("confirm"))
        return setError("Les deux mots de passe diffèrent.");
      data.delete("confirm");
    }
    setError("");
    setBusy(true);
    try {
      const send = change ? privateFetch : fetch;
      const response = await send("/api/auth/" + mode, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(data)),
      });
      if (!response.ok) {
        setError((await response.json()).error?.message ?? unavailable);
        setBusy(false);
        return;
      }
      if (change) lockTabs();
      else location.replace("/");
    } catch {
      setBusy(false);
      setError(unavailable);
    }
  }
  return (
    <form
      onSubmit={submit}
      className="space-y-4 text-sm font-medium"
      aria-busy={busy}
    >
      {setup && (
        <>
          <div className="rounded-xl bg-blue-50 p-3 font-normal leading-5 text-blue-950 dark:bg-blue-950 dark:text-blue-100">
            Dans le terminal du projet, lancez
            <code className="my-1 block break-words font-semibold">
              npm run auth:setup --prefix server
            </code>
            Le code reste valide 10 minutes.
          </div>
          <label className="block">
            Code d’activation
            <input
              name="code"
              autoComplete="off"
              type="password"
              className={field}
              required
            />
          </label>
          <label className="block">
            Nom affiché
            <input
              name="displayName"
              autoComplete="name"
              className={field}
              maxLength={100}
              required
            />
          </label>
        </>
      )}
      {change ? (
        <Secret name="current" label="Mot de passe actuel" current />
      ) : (
        <label className="block">
          Courriel
          <input
            type="email"
            autoComplete="username"
            name="email"
            className={field}
            maxLength={254}
            required
          />
        </label>
      )}
      <Secret
        name="password"
        label={change ? "Nouveau mot de passe" : "Mot de passe"}
        current={mode === "login"}
      />
      {mode !== "login" && (
        <>
          <p className="font-normal text-slate-600 dark:text-slate-300">
            Choisissez une phrase unique de 15 à 128 caractères.
          </p>
          <Secret name="confirm" label="Confirmer le mot de passe" />
        </>
      )}
      {error && (
        <p role="alert" className="text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      <button
        disabled={busy}
        className="w-full rounded-xl bg-blue-700 px-3 py-3 font-semibold text-white transition-colors hover:bg-blue-800 disabled:opacity-60"
      >
        {busy
          ? "Vérification…"
          : setup
            ? "Activer mon compte"
            : change
              ? "Modifier le mot de passe"
              : "Se connecter"}
      </button>
    </form>
  );
}

type State =
  "loading" | "failed" | "private" | "register" | "login" | "expired";
export function AuthGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>("loading");
  useEffect(() => {
    const abort = new AbortController();
    const channel = new BroadcastChannel(locked);
    let timer = 0,
      deadline = 0,
      idleMs = 0,
      expiresAt = 0;
    function lock() {
      abort.abort();
      window.clearTimeout(timer);
      setState("expired");
    }
    function reset() {
      window.clearTimeout(timer);
      deadline = Math.min(Date.now() + idleMs, expiresAt);
      timer = window.setTimeout(lock, Math.max(0, deadline - Date.now()));
    }
    function checkTime() {
      if (deadline && Date.now() >= deadline) lock();
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) location.reload();
    }
    function hide(e: PageTransitionEvent) {
      if (e.persisted) lock();
    }
    channel.onmessage = lock;
    const { signal } = abort;
    window.addEventListener(locked, lock, { signal });
    window.addEventListener(activity, reset, { signal });
    document.addEventListener("visibilitychange", checkTime, { signal });
    window.addEventListener("pageshow", restore, { signal });
    window.addEventListener("pagehide", hide, { signal });
    async function check() {
      try {
        const r = await fetch("/api/auth/session", {
          signal,
          cache: "no-store",
        });
        if (!r.ok) throw Error();
        const info = await r.json();
        if (signal.aborted) return;
        if (!info.authenticated)
          return setState(info.setupRequired ? "register" : "login");
        idleMs = info.idleMs;
        expiresAt = info.expiresAt;
        reset();
        setState("private");
      } catch {
        if (!signal.aborted) setState("failed");
      }
    }
    void check();
    return () => {
      abort.abort();
      channel.close();
      window.clearTimeout(timer);
    };
  }, []);
  if (state === "private") return children;
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 bg-[radial-gradient(ellipse_at_top,#dbeafe,transparent_65%)] px-4 py-8 text-slate-950 dark:bg-slate-950 dark:bg-[radial-gradient(ellipse_at_top,#172554,transparent_65%)] dark:text-slate-50">
      <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-blue-950/5 motion-safe:animate-in motion-safe:fade-in dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <div className="mb-7 flex items-center gap-3">
          <span className="rounded-xl bg-blue-700 p-2.5 text-white">
            <Wallet aria-hidden />
          </span>
          <span className="mr-auto text-xl font-bold tracking-tight">
            FinTrack
          </span>
          <ThemeToggle />
        </div>
        {state === "loading" ? (
          <p role="status">Vérification de la session…</p>
        ) : state === "failed" ? (
          <>
            <p role="alert">{unavailable}</p>
            <Button className="mt-4" onClick={() => location.reload()}>
              Réessayer
            </Button>
          </>
        ) : (
          <>
            <h1 className="mb-5 text-2xl font-semibold tracking-tight">
              {state === "register" ? "Activez votre espace" : "Connexion"}
            </h1>
            {state === "expired" && (
              <p role="status" className="mb-4 text-sm">
                Session fermée. Connectez-vous pour accéder à vos finances.
              </p>
            )}
            <AuthForm mode={state === "register" ? "register" : "login"} />
          </>
        )}
      </section>
    </main>
  );
}
