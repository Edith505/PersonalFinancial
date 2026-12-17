const formatter = new Intl.DateTimeFormat("fr-CA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function cycleDate(value?: string | null) {
  return value ? formatter.format(new Date(value)) : "À configurer";
}

export const frequencyLabels: Record<string, string> = {
  ONCE: "Unique",
  WEEKLY: "Hebdomadaire",
  BIWEEKLY: "Toutes les deux semaines",
  MONTHLY: "Mensuel",
  QUARTERLY: "Trimestriel",
  YEARLY: "Annuel",
};
