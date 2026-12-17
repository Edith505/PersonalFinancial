import { NavLink } from "react-router";
import { navigationItems } from "@/routes/navigation";

type SidebarProps = {
  onNavigate?: () => void;
};

export function Sidebar({ onNavigate }: SidebarProps) {
  return (
    <nav aria-label="Navigation principale" className="space-y-1">
      {navigationItems.map(({ path, label, icon: Icon, color }) => (
        <NavLink
          key={path}
          to={path}
          end={path === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            [
              "flex items-center gap-3 rounded-xl px-4 py-3 text-sm",
              "focus-visible:outline-2 focus-visible:outline-offset-2",
              "focus-visible:outline-blue-600",
              isActive
                ? "bg-blue-50 font-semibold text-blue-700 dark:bg-blue-950 dark:text-blue-200"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800",
              !isActive && "[&:not(:hover,:focus-visible,:active)>svg]:text-inherit",
            ].filter(Boolean).join(" ")
          }
        >
          <Icon
            aria-hidden="true"
            className={`size-5 shrink-0 motion-safe:transition-colors motion-safe:duration-150 ${
              path === "/settings" ? "text-blue-600 dark:text-blue-400" : color
            }`}
          />
          <span>{label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
