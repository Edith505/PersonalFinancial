import { AuthGate } from "@/features/auth/AuthGate";
import { lazy, Suspense } from "react";
import { BrowserRouter, Route, Routes } from "react-router";
import { AppLayout } from "@/layouts/AppLayout";
import { ModulePlaceholderPage } from "@/pages/ModulePlaceholderPage";
import { navigationItems } from "@/routes/navigation";
const DashboardPage = lazy(() =>
  import("@/pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
import { AccountsPage } from "@/pages/AccountsPage";
import { CategoriesPage } from "@/pages/CategoriesPage";
const TransactionsPage = lazy(() =>
  import("@/pages/TransactionsPage").then((m) => ({ default: m.TransactionsPage })),
);
import { TransfersPage } from "@/pages/TransfersPage";
import { BudgetsPage } from "@/pages/BudgetsPage";
const CardsPage = lazy(() =>
  import("@/pages/CardsPage").then((m) => ({ default: m.CardsPage })),
);
import { ProfilesPage } from "@/pages/ProfilesPage";
import { SettingsPage } from "@/pages/SettingsPage";
const PlanningPage = lazy(() =>
  import("@/pages/PlanningPage").then((m) => ({ default: m.PlanningPage })),
);
const ReportsPage = lazy(() =>
  import("@/pages/ReportsPage").then((m) => ({ default: m.ReportsPage })),
);

export default function App() {
  return (
    <AuthGate><BrowserRouter>
      <Suspense fallback={<p role="status">Chargement…</p>}>
        <Routes>
          <Route element={<AppLayout />}>
            {navigationItems.map(({ path, label }) => (
              <Route
                key={path}
                path={path}
                element={
                  path === "/" ? (
                    <DashboardPage />
                  ) : path === "/accounts" ? (
                    <AccountsPage />
                  ) : path === "/categories" ? (
                    <CategoriesPage />
                  ) : path === "/transactions" ? (
                    <TransactionsPage />
                  ) : path === "/transfers" ? (
                    <TransfersPage />
                  ) : path === "/budgets" ? (
                    <BudgetsPage />
                  ) : path === "/cards" ? (
                    <CardsPage />
                  ) : path === "/profiles" ? (
                    <ProfilesPage />
                  ) : path === "/settings" ? (
                    <SettingsPage />
                  ) : [
                      "/savings",
                      "/goals",
                      "/projects",
                      "/debts",
                      "/schedule",
                    ].includes(path) ? (
                    <PlanningPage key={path} path={path} />
                  ) : ["/reports", "/analytics", "/income"].includes(path) ? (
                    <ReportsPage key={path} path={path} />
                  ) : (
                    <ModulePlaceholderPage title={label} />
                  )
                }
              />
            ))}

            <Route
              path="*"
              element={
                <section>
                  <h1 className="text-3xl font-semibold">Page introuvable</h1>
                  <p className="mt-3 text-muted-foreground">
                    Utilisez le menu pour rejoindre un module.
                  </p>
                </section>
              }
            />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter></AuthGate>
  );
}
