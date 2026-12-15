import { ModuleIcon } from "@/components/navigation/ModuleIcon";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  ArrowUpRight,
  ReceiptText,
  CalendarDays,
  ArrowLeftRight,
  ChartPie,
} from "lucide-react";
import { useRef } from "react";
import { formatMoney } from "@/lib/format-money";
import type { TransactionsResponse } from "@/features/transactions/transactions-api";
import "./wallet.css";
import { CardFace } from "@/features/cards/CardColorPicker";
import { CardSummary } from "./CardSummary";
import { useData } from "@/lib/api";
import type { Plan } from "./PlanningPage";
import { Button } from "@/components/ui/button";
import { CreateCardForm } from "@/features/cards/CreateCardForm";
import { CardStatusControl } from "@/features/cards/CardStatusControl";
import { EditCardForm } from "@/features/cards/EditCardForm";
import {
  fetchCards,
  type CardFilter,
  type CardsResponse,
  type PaymentCard,
} from "@/features/cards/cards-api";

type LoadState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "success"; data: CardsResponse };

const filters: Array<{ value: CardFilter; label: string }> = [
  { value: "ALL", label: "Toutes" },
  { value: "ACTIVE", label: "Actives" },
  { value: "INACTIVE", label: "Inactives" },
];
const brands: Record<PaymentCard["brand"], string> = {
  VISA: "Visa",
  MASTERCARD: "Mastercard",
  AMEX: "American Express",
  OTHER: "Autre réseau",
};
const types: Record<PaymentCard["type"], string> = {
  CREDIT: "Crédit",
  DEBIT: "Débit",
  PREPAID: "Prépayée",
  OTHER: "Autre type",
};

function CardDetails({
  card,
  onUpdated,
  plan,
}: {
  plan: ReturnType<typeof useData<Plan>>;
  card: PaymentCard;
  onUpdated: (card: PaymentCard, action: "edit" | "status") => void;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmingStatus, setConfirmingStatus] = useState(false);
  const expiry =
    card.expiryMonth !== null && card.expiryYear !== null
      ? `${String(card.expiryMonth).padStart(2, "0")}/${card.expiryYear}`
      : "Non renseignée";

  return (
    <article className="overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <h2 className="font-semibold">{card.nickname}</h2>
        <span
          className={
            card.isActive
              ? "text-emerald-700 dark:text-emerald-400"
              : "text-muted-foreground"
          }
        >
          {card.isActive ? "● Active" : "○ Inactive"}
        </span>
      </div>
      <p className="px-6 text-sm text-muted-foreground">
        {brands[card.brand]} · {types[card.type]} · •••• {card.last4}
      </p>
      <dl className="grid grid-cols-2 gap-4 p-6 text-sm">
        <div>
          <dt className="text-muted-foreground">Titulaire</dt>
          <dd className="mt-1 break-words font-medium">
            {card.cardholderName}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Expiration</dt>
          <dd className="mt-1 font-medium">{expiry}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Compte associé</dt>
          <dd className="mt-1 break-words font-medium">
            {card.linkedAccount.name} ({card.linkedAccount.currencyCode})
            {!card.linkedAccount.isActive && " · Compte inactif"}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Profil du compte</dt>
          <dd className="mt-1 break-words font-medium">
            {card.linkedAccount.financialProfile.name}
          </dd>
        </div>
      </dl>
      <CardSummary card={card} plan={plan} />
      {editing ? (
        <EditCardForm
          card={card}
          onCancel={() => setEditing(false)}
          onUpdated={(updated) => {
            setEditing(false);
            onUpdated(updated, "edit");
          }}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 px-6 pb-4">
            <Button
              type="button"
              variant="outline"
              disabled={confirmingStatus}
              onClick={() => setEditing(true)}
            >
              Modifier
            </Button>
            {!confirmingStatus && (
              <Link
                to={`/transactions?paymentCardId=${encodeURIComponent(card.id)}`}
                className="rounded-lg px-3 py-2 text-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Voir les dépenses
              </Link>
            )}
          </div>
          <CardStatusControl
            card={card}
            onConfirmingChange={setConfirmingStatus}
            onUpdated={(updated) => onUpdated(updated, "status")}
          />
        </>
      )}
    </article>
  );
}

function WalletActivity({ card }: { card: PaymentCard }) {
  const query = "paymentCardId=" + encodeURIComponent(card.id);
  const { data, loading } = useData<TransactionsResponse>(
    "transactions?type=EXPENSE&status=POSTED&pageSize=5&" + query,
  );
  return (
    <div className="min-w-0 space-y-5">
      <div className="grid grid-cols-3 gap-3">
        {(
          [
            [ArrowLeftRight, "Virements", "/transfers"],
            [CalendarDays, "Échéances", "/schedule"],
            [ChartPie, "Analyses", "/analytics"],
          ] as const
        ).map(([Icon, title, url]) => (
          <Link key={String(url)} to={String(url)} className="wallet-action">
            <ModuleIcon path={url} icon={Icon} className="size-[22px]" />
            {String(title)}
          </Link>
        ))}
      </div>
      <div className="rounded-2xl border bg-card p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Dernières dépenses</h2>
          <Link
            className="text-sm font-medium text-indigo-700 dark:text-indigo-300"
            to={"/transactions?" + query}
          >
            Tout voir <ArrowUpRight className="inline size-4" />
          </Link>
        </div>
        {!data ? (
          loading
        ) : !data.items.length ? (
          <p className="text-sm text-muted-foreground">
            Aucune dépense comptabilisée sur cette carte.
          </p>
        ) : (
          data.items.map((t) => (
            <div
              className="flex items-center gap-3 border-t py-3 text-sm"
              key={t.id}
            >
              <ReceiptText className="size-5 shrink-0 text-indigo-500" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{t.description}</p>
                <p className="text-xs text-muted-foreground">
                  {t.transactionDate.slice(0, 10)} · {t.category?.name}
                </p>
              </div>
              <strong className="tabular-nums">
                {formatMoney(t.amountMinor, t.minorUnit, t.currencyCode)}
              </strong>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function CardsPage() {
  const [selected, select] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  const plan = useData<Plan>("planning");
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<CardFilter>("ALL");
  const [refreshKey, setRefreshKey] = useState(0);
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [showForm, setShowForm] = useState(false);
  const [success, setSuccess] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    async function load() {
      try {
        const data = await fetchCards(page, filter, controller.signal);
        if (!controller.signal.aborted) setState({ status: "success", data });
      } catch (cause) {
        if (!controller.signal.aborted) {
          setState({
            status: "error",
            message:
              cause instanceof Error
                ? cause.message
                : "Impossible de charger les cartes.",
          });
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [page, filter, refreshKey]);

  function reload() {
    plan.reload();
    setState({ status: "loading" });
    setRefreshKey((value) => value + 1);
  }

  function changePage(value: number) {
    setState({ status: "loading" });
    setPage(value);
  }

  const cards = state.status === "success" ? state.data.items : [];
  const current = cards.find((c) => c.id === selected) ?? cards[0];
  const index = cards.indexOf(current);
  const account = plan.data?.accounts.find(
    (a) => a.id === current?.linkedAccount.id,
  );
  const next = plan.data?.schedules.find(
    (s) => s.paymentCardId === current?.id,
  );
  useEffect(() => {
    const row = rail.current;
    const el = row?.children[index];
    if (!row || !el) return;
    const reveal = () => {
      const bounds = row.getBoundingClientRect();
      const card = el.getBoundingClientRect();
      const padding = parseFloat(getComputedStyle(row).paddingLeft);
      if (
        card.left < bounds.left + padding - 1 ||
        card.right > bounds.right - padding + 1
      )
        row.scrollLeft += card.left - bounds.left - padding;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(row);
    return () => observer.disconnect();
  }, [index, current?.id]);
  const create = () => {
    setSuccess("");
    setShowForm(true);
  };
  return (
    <section className="wallet" aria-labelledby="cards-title">
      <header className="wallet-hero">
        <svg viewBox="0 0 280 180" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <path
              key={i}
              transform={`translate(${(i % 4) * 70 - Math.floor(i / 4) * 18} ${Math.floor(i / 4) * 60})`}
              d={i % 2 ? "M0 0H70L18 60Z" : "M0 0H70L52 60H-18Z"}
              fill={i % 3 ? "#fff" : "#541b35"}
              opacity={i % 2 ? ".16" : ".08"}
            />
          ))}
        </svg>
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <h1
            id="cards-title"
            className="flex items-center gap-3 text-3xl font-semibold tracking-tight"
          >
            <ModuleIcon path="/cards" className="size-6" />
            Mes cartes
          </h1>
          <div className="flex gap-2">
            <Button
              aria-label="Actualiser"
              title="Actualiser"
              size="icon"
              variant="secondary"
              disabled={state.status === "loading"}
              onClick={reload}
            >
              <RefreshCw />
            </Button>
            <Button
              disabled={showForm}
              aria-expanded={showForm}
              onClick={create}
            >
              <Plus />
              Nouvelle carte
            </Button>
          </div>
        </div>
        {current && (
          <div className="wallet-stats">
            <div>
              <small>Compte associé</small>
              <strong>{current.linkedAccount.name}</strong>
            </div>
            <div>
              <small>Solde du compte</small>
              <strong>
                {account
                  ? formatMoney(account.balance, account.unit, account.code)
                  : "…"}
              </strong>
            </div>
            <div>
              <small>Prochaine échéance</small>
              <strong>{next?.nextDueDate ?? "Aucune"}</strong>
            </div>
          </div>
        )}
      </header>
      <div className="wallet-content">
        {showForm && (
          <CreateCardForm
            onCancel={() => setShowForm(false)}
            onCreated={(card) => {
              setShowForm(false);
              select(card.id);
              setSuccess("Carte créée · " + card.nickname);
              setFilter("ACTIVE");
              setPage(1);
              reload();
            }}
          />
        )}
        {state.status === "loading" && (
          <p className="wallet-notice" role="status">
            Chargement des cartes…
          </p>
        )}
        {state.status === "error" && (
          <div className="wallet-notice" role="alert">
            {state.message} <Button onClick={reload}>Réessayer</Button>
          </div>
        )}
        {state.status === "success" && (
          <>
            <div
              className="wallet-rail"
              ref={rail}
              role="group"
              aria-label="Choisir une carte"
            >
              {cards.map((card) => (
                <button
                  key={card.id}
                  type="button"
                  aria-pressed={current.id === card.id}
                  onClick={() => select(card.id)}
                  aria-label={
                    card.nickname +
                    " •••• " +
                    card.last4 +
                    (card.isActive ? "" : " inactive")
                  }
                >
                  <CardFace
                    color={card.visualTheme}
                    nickname={card.nickname}
                    last4={card.last4}
                    month={String(card.expiryMonth ?? "")}
                    year={String(card.expiryYear ?? "")}
                    brand={card.brand}
                    holder={card.cardholderName}
                  />
                </button>
              ))}
              {!showForm && (
                <button className="wallet-add" onClick={create}>
                  <Plus />
                  Ajouter une carte
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Filtrer les cartes"
                className="flex flex-wrap gap-1"
              >
                {filters.map((f) => (
                  <Button
                    key={f.value}
                    size="sm"
                    variant={filter === f.value ? "default" : "ghost"}
                    aria-pressed={filter === f.value}
                    onClick={() => {
                      setFilter(f.value);
                      setPage(1);
                      setSuccess("");
                    }}
                  >
                    {f.label}
                  </Button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span>
                  {state.data.pagination.total} carte
                  {state.data.pagination.total !== 1 ? "s" : ""}
                </span>
                {cards.length > 1 && (
                  <>
                    <Button
                      variant="outline"
                      size="icon"
                      disabled={index <= 0}
                      aria-label="Carte précédente"
                      onClick={() => select(cards[index - 1].id)}
                    >
                      <ChevronLeft />
                    </Button>
                    <Button
                      variant="outline"
                      size="icon"
                      disabled={index >= cards.length - 1}
                      aria-label="Carte suivante"
                      onClick={() => select(cards[index + 1].id)}
                    >
                      <ChevronRight />
                    </Button>
                  </>
                )}
              </div>
            </div>
            {success && (
              <p
                role="status"
                className="text-sm text-emerald-700 dark:text-emerald-300"
              >
                {success}
              </p>
            )}
            {current ? (
              <div className="grid items-start gap-5 xl:grid-cols-[1.15fr_1fr]">
                <CardDetails
                  key={current.id}
                  card={current}
                  plan={plan}
                  onUpdated={(updated, action) => {
                    select(updated.id);
                    setSuccess(
                      action === "edit"
                        ? "Carte modifiée · " + updated.nickname
                        : updated.isActive
                          ? "Carte réactivée"
                          : "Carte désactivée",
                    );
                    if (
                      action === "status" &&
                      filter !== "ALL" &&
                      cards.length === 1 &&
                      page > 1
                    )
                      setPage(page - 1);
                    reload();
                  }}
                />
                <WalletActivity card={current} key={"activity" + current.id} />
              </div>
            ) : (
              <p>Aucune carte pour ce filtre.</p>
            )}
            {state.data.pagination.totalPages > 1 && (
              <nav
                aria-label="Pagination des cartes"
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <Button
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => changePage(page - 1)}
                >
                  Précédent
                </Button>
                <span>
                  Page {page} sur {state.data.pagination.totalPages}
                </span>
                <Button
                  variant="outline"
                  disabled={page >= state.data.pagination.totalPages}
                  onClick={() => changePage(page + 1)}
                >
                  Suivant
                </Button>
              </nav>
            )}
          </>
        )}
      </div>
    </section>
  );
}
