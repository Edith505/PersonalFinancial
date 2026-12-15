import { BrowserRouter, Route, Routes } from "react-router";
import { AppLayout } from "@/layouts/AppLayout";
import { ModulePlaceholderPage } from "@/pages/ModulePlaceholderPage";
import { navigationItems } from "@/routes/navigation";
import { DashboardPage } from "@/pages/DashboardPage";
import { AccountsPage } from "@/pages/AccountsPage";
import { CategoriesPage } from "@/pages/CategoriesPage";
import { TransactionsPage } from "@/pages/TransactionsPage";
import { TransfersPage } from "@/pages/TransfersPage";
import { BudgetsPage } from "@/pages/BudgetsPage";
import { CardsPage } from "@/pages/CardsPage";
import { ProfilesPage } from "@/pages/ProfilesPage";
import { SettingsPage } from "@/pages/SettingsPage";
import {PlanningPage} from "@/pages/PlanningPage";
import {ReportsPage} from "@/pages/ReportsPage";

export default function App() {
  return (
    <BrowserRouter>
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
                ) : ["/savings","/goals","/projects","/debts","/schedule"].includes(path) ? (
                  <PlanningPage key={path} path={path}/>
                ) : ["/reports","/analytics","/income"].includes(path) ? (
                  <ReportsPage key={path} path={path}/>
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
                <h1 className="text-3xl font-semibold">
                  Page introuvable
                </h1>
                <p className="mt-3 text-muted-foreground">
                  Utilisez le menu pour rejoindre un module.
                </p>
              </section>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
