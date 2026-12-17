import { NavLink } from "react-router";
import { navigationItems } from "@/routes/navigation";

const sidebarColors: Record<string, string> = {
  "/": "text-[#2159ce] dark:text-[#79a8ff]",
  "/transactions": "text-[#7533be] dark:text-[#bc91ff]",
  "/categories": "text-[#b02379] dark:text-[#ff87cb]",
  "/accounts": "text-[#00758d] dark:text-[#55d6f1]",
  "/profiles": "text-[#946321] dark:text-[#e8b780]",
  "/cards": "text-[#4642b6] dark:text-[#999bff]",
  "/budgets": "text-[#906d00] dark:text-[#f8d44f]",
  "/income": "text-[#087944] dark:text-[#51df95]",
  "/schedule": "text-[#bc500d] dark:text-[#ffa25e]",
  "/transfers": "text-[#9a29ac] dark:text-[#e983fb]",
  "/savings": "text-[#00776c] dark:text-[#42deca]",
  "/debts": "text-[#c32e3b] dark:text-[#ff8187]",
  "/goals": "text-[#527810] dark:text-[#b0df56]",
  "/projects": "text-[#096eaf] dark:text-[#69c3ff]",
  "/reports": "text-[#923b58] dark:text-[#f2a0af]",
  "/analytics": "text-[#31782d] dark:text-[#87df75]",
  "/settings": "text-[#52506c] dark:text-[#d6cef4]",
};

type SidebarProps = {
  compact?: boolean;
  onNavigate?: () => void;
};

export function Sidebar({ onNavigate, compact = false }: SidebarProps) {
  return (
    <nav aria-label="Navigation principale" className="space-y-1">
      {navigationItems.map(({ path, label, icon: Icon }) => (
        <NavLink
          key={path}
          to={path}
          end={path === "/"}
          title={compact ? label : undefined}
          onClick={(event) => {
            if (
              !event.ctrlKey &&
              !event.metaKey &&
              !event.shiftKey &&
              !event.altKey
            )
              onNavigate?.();
          }}
          className={({ isActive }) =>
            [
              "ft-link relative flex items-center gap-3 rounded-xl py-3 text-sm",
              compact ? "justify-center" : "px-4",
              "focus-visible:outline-2 focus-visible:outline-offset-2",
              "focus-visible:outline-blue-600",
              isActive
                ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-200"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              !isActive &&
                "[&:not(:hover,:focus-visible,:active)>svg]:text-inherit",
            ]
              .filter(Boolean)
              .join(" ")
          }
        >
          <Icon
            aria-hidden="true"
            className={`size-5 shrink-0 motion-safe:transition-colors motion-safe:duration-150 ${sidebarColors[path]}`}
          />
          <span className={compact ? "sr-only" : "whitespace-nowrap"}>
            {label}
          </span>
        </NavLink>
      ))}
    </nav>
  );
}
