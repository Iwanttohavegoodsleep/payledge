/** "at 2:14 PM" for today, or "on Dec 27 at 2:14 PM", on the store's clock. */
export function when(time: Date, timeZone: string, now = new Date()) {
  const part = (options: Intl.DateTimeFormatOptions, date = time) =>
    // Some versions put a narrow space before PM.
    new Intl.DateTimeFormat("en-US", { timeZone, ...options }).format(date).replace(/\s/g, " ");
  const day = (date: Date) => part({ year: "numeric", month: "numeric", day: "numeric" }, date);
  const clock = `at ${part({ hour: "numeric", minute: "2-digit" })}`;
  if (day(time) === day(now)) return clock;
  const sameYear = part({ year: "numeric" }) === part({ year: "numeric" }, now);
  return `on ${part({ month: "short", day: "numeric", ...(!sameYear && { year: "numeric" }) })} ${clock}`;
}
