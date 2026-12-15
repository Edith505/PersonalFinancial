import type { LucideIcon } from "lucide-react";
import { navigationItems } from "@/routes/navigation";

type Props = {
  path: string;
  icon?: LucideIcon;
  className?: string;
};

export function ModuleIcon({ path, icon, className = "size-5" }: Props) {
  const item = navigationItems.find((entry) => entry.path === path);
  if (!item) return null;
  const Icon = icon ?? item.icon;
  return (
    <Icon
      aria-hidden="true"
      className={`shrink-0 ${item.color} ${className}`}
    />
  );
}
