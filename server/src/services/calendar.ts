export function advance(start: string, due: string, frequency: string) {
  if (frequency === "ONCE") return null;
  const d = new Date(due);
  if (frequency === "WEEKLY" || frequency === "BIWEEKLY")
    d.setUTCDate(d.getUTCDate() + (frequency === "WEEKLY" ? 7 : 14));
  else {
    d.setUTCMonth(
      d.getUTCMonth() +
        (frequency === "YEARLY" ? 12 : frequency === "QUARTERLY" ? 3 : 1),
      1,
    );
    const last = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
    ).getUTCDate();
    d.setUTCDate(Math.min(last, Number(start.slice(-2))));
  }
  return d.toISOString().slice(0, 10);
}
