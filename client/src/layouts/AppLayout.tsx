import { Notifications } from "@/components/feedback/Notifications";
import { Suspense, useEffect, useRef, useState } from "react";
import { Wallet, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { Outlet, useLocation } from "react-router";
import { PageContainer } from "@/components/layout/PageContainer";
import { Topbar } from "@/components/layout/Topbar";
import { Sidebar } from "@/components/navigation/Sidebar";
import { Button } from "@/components/ui/button";
import "./navigation.css";

const preference = "fintrack:compact-sidebar";

export function AppLayout() {
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem(preference) === "true";
    } catch {
      return false;
    }
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const previous = useRef(pathname);

  useEffect(() => {
    const desktop = matchMedia("(min-width: 64rem)");
    const close = () => drawer.current?.close();
    desktop.addEventListener("change", close);
    return () => desktop.removeEventListener("change", close);
  }, []);

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    drawer.current?.close();
    window.scrollTo(0, 0);
    document.getElementById("main-content")?.focus({ preventScroll: true });
  }, [pathname]);

  function toggleCompact() {
    setCompact(!compact);
    try {
      localStorage.setItem(preference, String(!compact));
    } catch {
      /* La préférence reste valable dans cet onglet. */
    }
  }

  const toggleLabel = compact ? "Développer le menu" : "Réduire le menu";
  return (
    <div
      data-compact={compact}
      className="ft-shell min-h-screen bg-slate-50 text-slate-950 dark:bg-slate-950 dark:text-slate-50"
    >
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-blue-600 px-4 py-3 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Aller au contenu
      </a>
      <aside
        id="desktop-navigation"
        className="fixed inset-y-0 left-0 hidden overflow-y-auto overflow-x-hidden border-r border-slate-200 bg-white px-3 py-5 dark:border-slate-800 dark:bg-slate-900 lg:block"
      >
        <div
          className={
            compact
              ? "mb-5 flex justify-center"
              : "mb-5 flex items-center gap-2 pl-3"
          }
        >
          {!compact && (
            <>
              <Wallet
                aria-hidden
                className="size-6 shrink-0 text-blue-600 dark:text-blue-400"
              />
              <span className="mr-auto whitespace-nowrap font-semibold tracking-tight">
                FinTrack
              </span>
            </>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="shrink-0"
            onClick={toggleCompact}
            aria-label={toggleLabel}
            title={toggleLabel}
            aria-expanded={!compact}
            aria-controls="desktop-links"
          >
            {compact ? (
              <PanelLeftOpen aria-hidden />
            ) : (
              <PanelLeftClose aria-hidden />
            )}
          </Button>
        </div>
        <div id="desktop-links">
          <Sidebar compact={compact} />
        </div>
      </aside>

      <div className="ft-workspace min-w-0">
        <Topbar
          menuOpen={menuOpen}
          onToggleMenu={() => {
            drawer.current?.showModal();
            setMenuOpen(true);
            drawer.current
              ?.querySelector("a[aria-current]")
              ?.scrollIntoView({ block: "nearest" });
          }}
        />
        <dialog
          ref={drawer}
          id="mobile-navigation"
          aria-label="Menu principal"
          onClose={() => setMenuOpen(false)}
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              e.clientX >= e.currentTarget.getBoundingClientRect().right
            )
              e.currentTarget.close();
          }}
          className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-80 max-w-[88vw] overscroll-contain bg-white text-slate-950 shadow-xl backdrop:bg-slate-950/40 dark:bg-slate-900 dark:text-slate-50"
        >
          <div className="sticky top-0 z-10 flex items-center gap-3 border-b bg-inherit px-5 py-4">
            <Wallet
              aria-hidden
              className="size-6 text-blue-600 dark:text-blue-400"
            />
            <span className="mr-auto font-semibold">FinTrack</span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Fermer le menu"
              onClick={() => drawer.current?.close()}
            >
              <X aria-hidden />
            </Button>
          </div>
          <div className="p-4">
            <Sidebar onNavigate={() => drawer.current?.close()} />
          </div>
        </dialog>

        <PageContainer>
          <Suspense
            key={pathname}
            fallback={
              <div role="status" className="flex items-center gap-3 py-8">
                <span
                  aria-hidden
                  className="size-5 rounded-full border-2 border-blue-500 border-r-transparent motion-safe:animate-spin"
                />
                Chargement de la page…
              </div>
            }
          >
            <div className="ft-page">
              <Outlet />
            </div>
          </Suspense>
        </PageContainer>
        <Notifications />
      </div>
    </div>
  );
}
