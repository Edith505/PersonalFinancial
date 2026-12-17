import { useData } from "@/lib/api";
import type { TransactionOptions } from "@/features/transactions/transactions-api";
import { notify } from "@/lib/notify";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/format-money";
import { CreateTransactionForm } from "@/features/transactions/CreateTransactionForm";
import { TransactionActions } from "@/features/transactions/TransactionCancelAction";
import { TransactionScopeFilters } from "@/features/transactions/TransactionScopeFilters";
import { TransactionPeriodFilters } from "@/features/transactions/TransactionPeriodFilters";
import {
  fetchTransactions,
  type TransactionSort,
  type TransactionFilter,
  type TransactionStatusFilter,
  type TransactionsResponse,
} from "@/features/transactions/transactions-api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: TransactionsResponse };

const filters: Array<{ value: TransactionFilter; label: string }> = [
  { value: "ALL", label: "Toutes" },
  { value: "EXPENSE", label: "Dépenses" },
  { value: "INCOME", label: "Revenus" },
];
const typeLabels = {
  INCOME: "Revenu",
  EXPENSE: "Dépense",
  ADJUSTMENT: "Ajustement",
};
const statusLabels = {
  POSTED: "Comptabilisée",
  PENDING: "En attente",
  CANCELLED: "Annulée",
};
const dateFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
});
const utcDateFormatter = new Intl.DateTimeFormat("fr-CA", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function TransactionsPage() {
  const [searchParams] = useSearchParams();
  const income = searchParams.get("type") === "INCOME";
  const initialAccount = searchParams.get("accountId") ?? "";
  const paymentCardId = searchParams.get("paymentCardId") ?? undefined;
  return (
    <TransactionsView
      key={JSON.stringify([paymentCardId, initialAccount, income])}
      income={income}
      initialAccount={initialAccount}
      paymentCardId={paymentCardId}
    />
  );
}

function TransactionsView({
  income,
  initialAccount,
  paymentCardId,
}: {
  initialAccount: string;
  income: boolean;
  paymentCardId: string | undefined;
}) {
  const isCardView = paymentCardId !== undefined;
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<TransactionFilter>(
    isCardView ? "EXPENSE" : income ? "INCOME" : "ALL",
  );
  const [category, setCategory] = useState("");
  const [subCategory, setSubCategory] = useState("");
  const { data: options, loading: optionsLoading } =
    useData<TransactionOptions>("transactions/options");
  const available =
    options?.categories.filter((c) => filter === "ALL" || c.type === filter) ??
    [];
  const [accountId, setAccountId] = useState(initialAccount);
  const [search, find] = useState("");
  const [draft, setDraft] = useState("");
  const [sort, setSort] = useState<TransactionSort>("recent");
  const [lastAccount, setLastAccount] = useState("");
  const [highlight, setHighlight] = useState("");
  const [leaving, setLeaving] = useState<{ id: string; account: string }>();

  const [profileId, setProfileId] = useState("");
  const [month, setMonth] = useState("");
  const [status, setStatus] = useState<TransactionStatusFilter>("ALL");
  const [refreshKey, setRefreshKey] = useState(0);
  const [showForm, setShowForm] = useState(false);
  const [state, setState] = useState<LoadState & { request?: string }>({
    status: "loading",
  });
  const request = JSON.stringify([
    page,
    filter,
    refreshKey,
    paymentCardId,
    accountId,
    profileId,
    month,
    status,
    search,
    sort,
    lastAccount,
    category,
    subCategory,
  ]);
  const pending = state.request !== request || draft.trim() !== search;

  useEffect(() => {
    const term = draft.trim();
    if (term === search) return;
    const timer = window.setTimeout(() => {
      find(term);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [draft, search]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const data = await fetchTransactions(
          page,
          filter,
          controller.signal,
          paymentCardId,
          accountId,
          profileId,
          { month, status },
          search,
          sort,
          lastAccount,
          category,
          subCategory,
        );
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, data.pagination.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setLeaving(undefined);
        setState({ status: "success", data, request });
      } catch (cause) {
        if (!controller.signal.aborted)
          setState({
            status: "error",
            request,
            message:
              cause instanceof Error
                ? cause.message
                : "Impossible de charger les transactions.",
          });
      }
    }
    void load();
    return () => controller.abort();
  }, [
    page,
    filter,
    refreshKey,
    paymentCardId,
    accountId,
    profileId,
    month,
    status,
    search,
    sort,
    lastAccount,
    category,
    subCategory,
    request,
  ]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => {
      setLastAccount(leaving.account);
      reload();
    }, 160);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    if (!highlight) return;
    const timer = window.setTimeout(() => setHighlight(""), 1200);
    return () => window.clearTimeout(timer);
  }, [highlight]);

  function reload() {
    setRefreshKey((value) => value + 1);
  }
  function changePage(value: number) {
    setPage(value);
  }

  return (
    <section aria-labelledby="transactions-title" className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            Votre espace financier
          </p>
          <h1
            id="transactions-title"
            className="flex items-center gap-3 mt-1 text-3xl font-semibold tracking-tight"
          >
            <ModuleIcon path="/transactions" className="size-7 print:hidden" />
            {isCardView ? "Dépenses de la carte" : "Transactions"}
          </h1>
          <p className="mt-2 text-muted-foreground">
            {isCardView
              ? "Retrouvez les dépenses associées à cette carte, y compris les dépenses annulées."
              : "Recherchez, triez et corrigez vos opérations."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={reload}
            disabled={pending}
          >
            Actualiser
          </Button>
          {!isCardView && (
            <Button
              type="button"
              disabled={showForm}
              aria-expanded={showForm}
              aria-controls={showForm ? "create-transaction-panel" : undefined}
              onClick={() => {
                setShowForm(true);
              }}
            >
              Nouvelle transaction
            </Button>
          )}
        </div>
      </header>
      {isCardView && (
        <div className="space-y-3 rounded-2xl border bg-card p-5">
          {state.status === "success" && state.data.filterCard && (
            <p className="break-words font-medium">
              {state.data.filterCard.nickname} · ••••{" "}
              {state.data.filterCard.last4}
              {!state.data.filterCard.isActive && " (carte inactive)"}
            </p>
          )}
          <nav
            aria-label="Navigation de l’historique de la carte"
            className="flex flex-wrap gap-4 text-sm"
          >
            <Link
              to="/cards"
              className="text-primary underline underline-offset-4"
            >
              Retour aux cartes
            </Link>
            <Link
              to="/transactions"
              className="text-primary underline underline-offset-4"
            >
              Voir toutes les transactions
            </Link>
          </nav>
        </div>
      )}

      {initialAccount && (
        <Link
          to="/accounts"
          className="inline-flex text-sm font-medium underline"
        >
          Retour aux comptes
        </Link>
      )}
      {showForm && (
        <CreateTransactionForm
          initialType={filter === "INCOME" ? "INCOME" : "EXPENSE"}
          onCancel={() => setShowForm(false)}
          onCreated={(transaction) => {
            setShowForm(false);
            setLastAccount(transaction.account.id);
            setHighlight(transaction.id);
            setDraft("");
            find("");
            setSort("recent");
            notify(
              `Transaction enregistrée · ${transaction.description} · ${statusLabels[transaction.status]}`,
            );
            setFilter(
              transaction.type === "ADJUSTMENT" ? "ALL" : transaction.type,
            );
            setAccountId("");
            setCategory("");
            setSubCategory("");
            setProfileId("");
            setMonth("");
            setStatus("ALL");
            setPage(1);
            reload();
          }}
        />
      )}
      {!isCardView && (
        <div
          role="group"
          aria-label="Filtrer les transactions par type"
          className="flex flex-wrap gap-2"
        >
          {filters.map((item) => (
            <Button
              key={item.value}
              type="button"
              variant={filter === item.value ? "default" : "outline"}
              aria-pressed={filter === item.value}
              onClick={() => {
                if (filter === item.value) return;

                setFilter(item.value);
                setCategory("");
                setSubCategory("");
                setPage(1);
              }}
            >
              {item.label}
            </Button>
          ))}
        </div>
      )}
      <form
        role="search"
        className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4"
        onSubmit={(e) => {
          e.preventDefault();
          find(draft.trim());
          setPage(1);
        }}
      >
        <label className="min-w-0 grow basis-64 text-sm font-medium">
          Description, commerçant ou catégorie
          <span className="relative mt-1 block">
            <Search
              size={17}
              aria-hidden
              className="absolute left-3 top-3 text-muted-foreground"
            />
            <input
              type="search"
              name="query"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={100}
              placeholder="Rechercher une transaction"
              className="w-full rounded-xl border bg-background py-2.5 pl-10 pr-3"
            />
          </span>
        </label>
        <label className="min-w-0 grow basis-52 text-sm font-medium">
          Trier par
          <select
            className="mt-1 block w-full rounded-xl border bg-background px-3 py-2.5"
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as TransactionSort);
              setPage(1);
            }}
          >
            <option value="recent">Plus récentes</option>
            <option value="oldest">Plus anciennes</option>
            <option value="highest">Montant décroissant par devise</option>
            <option value="lowest">Montant croissant par devise</option>
            <option value="description">Description (A à Z)</option>
          </select>
        </label>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setDraft("");
            find("");
            setPage(1);
            setSort("recent");
            setAccountId("");
            setCategory("");
            setSubCategory("");
            setProfileId("");
            setLastAccount("");
            setMonth("");
            setStatus("ALL");
            setFilter(isCardView ? "EXPENSE" : "ALL");
          }}
        >
          Réinitialiser
        </Button>
      </form>
      <details className="group space-y-3">
        <summary className="inline-flex items-center gap-2 rounded-xl border bg-card px-4 py-2 text-sm font-medium hover:bg-muted">
          <SlidersHorizontal size={16} aria-hidden />
          Filtres avancés
          <span className="text-muted-foreground">
            {[
              category,
              subCategory,
              accountId,
              profileId,
              month,
              status === "ALL" ? "" : status,
            ].filter(Boolean).length || ""}
          </span>
        </summary>
        {!options ? (
          optionsLoading
        ) : (
          <div className="action grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-2">
            <label>
              Catégorie
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setSubCategory("");
                  setPage(1);
                }}
              >
                <option value="">Toutes les catégories</option>
                {available.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {typeLabels[c.type]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Sous-catégorie
              <select
                disabled={!category}
                value={subCategory}
                onChange={(e) => {
                  setSubCategory(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">Toutes les sous-catégories</option>
                {available
                  .find((c) => c.id === category)
                  ?.subCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        <TransactionScopeFilters
          accountId={accountId}
          profileId={profileId}
          onChange={(nextAccountId, nextProfileId) => {
            if (nextAccountId === accountId && nextProfileId === profileId)
              return;

            setAccountId(nextAccountId);
            setProfileId(nextProfileId);
            setPage(1);
          }}
        />
        <TransactionPeriodFilters
          month={month}
          status={status}
          onApply={(nextMonth, nextStatus) => {
            if (nextMonth === month && nextStatus === status) return;

            setMonth(nextMonth);
            setStatus(nextStatus);
            setPage(1);
          }}
        />
      </details>
      <p className="text-sm text-muted-foreground">
        {pending && state.status === "success" && (
          <span role="status" className="sr-only">
            Actualisation des résultats…
          </span>
        )}
        Période et statut · {month || "toutes les dates"} ·{" "}
        {status === "ALL" ? "tous les statuts" : statusLabels[status]}.{" "}
        {month ? "Dates affichées en UTC." : "Dates affichées en heure locale."}
      </p>
      {state.status === "loading" && (
        <p
          role="status"
          className="rounded-2xl border bg-card p-8 text-muted-foreground"
        >
          Chargement des transactions…
        </p>
      )}
      {pending && state.status === "error" && (
        <p role="status" className="text-sm text-muted-foreground">
          Actualisation des résultats…
        </p>
      )}
      {!pending && state.status === "error" && (
        <div className="rounded-2xl border border-destructive/40 bg-card p-6">
          <p role="alert" className="text-destructive">
            {state.message}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={reload}
            className="mt-4"
          >
            Réessayer
          </Button>
        </div>
      )}
      {state.status === "success" && (
        <div
          aria-busy={pending}
          inert={pending}
          className="space-y-4 aria-busy:opacity-50"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-sm text-muted-foreground">
              {pending
                ? "Actualisation des résultats…"
                : `${state.data.pagination.total} transaction${state.data.pagination.total > 1 ? "s" : ""} pour ce filtre`}
            </p>
            {state.data.balance && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-950 dark:bg-blue-950 dark:text-blue-100">
                <Wallet size={17} aria-hidden />
                Solde actuel · {state.data.balance.name}
                <strong className="tabular-nums">
                  {formatMoney(
                    state.data.balance.balanceMinor,
                    state.data.balance.minorUnit,
                    state.data.balance.currencyCode,
                  )}
                </strong>
              </div>
            )}
          </div>
          {state.data.items.length === 0 ? (
            <div className="rounded-2xl border bg-card p-8">
              <h2 className="text-lg font-semibold">
                Aucune transaction sur cette page
              </h2>
              <p className="mt-2 text-muted-foreground">
                {isCardView
                  ? "Aucune dépense associée à cette carte sur cette page. Vous pouvez revenir aux cartes ou afficher toutes les transactions."
                  : "Choisissez un autre filtre ou enregistrez une première opération."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {state.data.items.map((transaction) => {
                const signedAmount =
                  transaction.type === "EXPENSE"
                    ? -BigInt(transaction.amountMinor)
                    : BigInt(transaction.amountMinor);
                return (
                  <li
                    key={transaction.id}
                    inert={leaving?.id === transaction.id}
                    onAnimationEnd={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        highlight === transaction.id
                      )
                        setHighlight("");
                    }}
                    className={`rounded-2xl border bg-card p-5 text-card-foreground shadow-sm ${leaving?.id === transaction.id ? "motion-safe:animate-out motion-safe:fade-out motion-safe:slide-out-to-left-2 motion-safe:fill-mode-forwards" : highlight === transaction.id ? "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-300 ring-2 ring-blue-400" : ""}`}
                  >
                    <article>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h2 className="break-words text-lg font-semibold">
                            {transaction.type !== "ADJUSTMENT" && (
                              <ModuleIcon
                                path={
                                  transaction.type === "INCOME"
                                    ? "/income"
                                    : "/debts"
                                }
                                icon={
                                  transaction.type === "INCOME"
                                    ? ArrowDownLeft
                                    : ArrowUpRight
                                }
                                className="mr-2 inline-block size-5 align-text-bottom"
                              />
                            )}
                            {transaction.description}
                          </h2>
                          <time
                            dateTime={transaction.transactionDate}
                            className="mt-1 block text-sm text-muted-foreground"
                          >
                            {(month ? utcDateFormatter : dateFormatter).format(
                              new Date(transaction.transactionDate),
                            )}
                            {month && " UTC"}
                          </time>
                        </div>
                        <p
                          className={`text-xl font-semibold tabular-nums ${transaction.status === "CANCELLED" ? "text-muted-foreground line-through" : signedAmount < 0n ? "text-red-700 dark:text-red-400" : "text-emerald-700 dark:text-emerald-400"}`}
                        >
                          {formatMoney(
                            signedAmount.toString(),
                            transaction.minorUnit,
                            transaction.currencyCode,
                          )}
                        </p>
                      </div>
                      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <dt className="text-muted-foreground">Compte</dt>
                          <dd className="break-words">
                            {transaction.account.name}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            Profil concerné
                          </dt>
                          <dd className="break-words">
                            {transaction.financialProfile.name}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Catégorie</dt>
                          <dd className="break-words">
                            {transaction.category?.name ?? "Sans catégorie"}
                            {transaction.subCategory &&
                              " · " + transaction.subCategory.name}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            Type et statut
                          </dt>
                          <dd>
                            {typeLabels[transaction.type]} (
                            {statusLabels[transaction.status]})
                          </dd>
                        </div>
                      </dl>
                      {transaction.paymentCard && (
                        <p className="mt-3 break-words text-sm text-muted-foreground">
                          Carte : {transaction.paymentCard.nickname} · ••••{" "}
                          {transaction.paymentCard.last4}
                          {!transaction.paymentCard.isActive &&
                            " (actuellement inactive)"}
                        </p>
                      )}
                      {transaction.merchant && (
                        <p className="mt-3 break-words text-sm text-muted-foreground">
                          Tiers : {transaction.merchant}
                        </p>
                      )}
                      {transaction.status === "CANCELLED" && (
                        <p className="mt-3 text-sm text-muted-foreground">
                          Transaction annulée, exclue du solde du compte.
                        </p>
                      )}
                      <TransactionActions
                        transaction={transaction}
                        onChanged={(cancelled) => {
                          notify(
                            cancelled
                              ? "Transaction annulée et conservée dans l’historique."
                              : "Transaction mise à jour.",
                          );
                          if (
                            cancelled &&
                            (status === "POSTED" || status === "PENDING") &&
                            !matchMedia("(prefers-reduced-motion: reduce)")
                              .matches
                          ) {
                            setLeaving({
                              id: transaction.id,
                              account: transaction.account.id,
                            });
                          } else {
                            setLastAccount(transaction.account.id);
                            setHighlight(transaction.id);
                            reload();
                          }
                        }}
                      />
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
          <nav
            aria-label="Pagination des transactions"
            className="flex flex-wrap items-center justify-between gap-4"
          >
            <Button
              type="button"
              variant="outline"
              disabled={page <= 1}
              onClick={() => changePage(page - 1)}
            >
              Précédent
            </Button>
            <form
              className="flex flex-wrap items-center gap-2 text-sm"
              key={page}
              onSubmit={(e) => {
                e.preventDefault();
                changePage(Number(new FormData(e.currentTarget).get("page")));
              }}
            >
              <label>
                Page{" "}
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, state.data.pagination.totalPages)}
                  name="page"
                  required
                  defaultValue={page}
                  onFocus={(e) => e.target.select()}
                  className="w-20 rounded-lg border bg-background p-2"
                />
              </label>
              sur {Math.max(1, state.data.pagination.totalPages)}
              <Button type="submit" variant="outline" size="sm">
                Aller
              </Button>
            </form>
            <Button
              type="button"
              variant="outline"
              disabled={page >= state.data.pagination.totalPages}
              onClick={() => changePage(page + 1)}
            >
              Suivant
            </Button>
          </nav>
        </div>
      )}
    </section>
  );
}
