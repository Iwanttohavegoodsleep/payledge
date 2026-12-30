import { shiftDay } from "@/lib/calendar";
import { needsName, paidWith, type Provider } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { payOrder } from "@/lib/pay-colors";
import { typedByHand } from "@/lib/reading";

/** Normalizes a typed reference number the same way Postgres generates `reference_key`. */
export function normalizeReferenceKey(input: string): string {
  return input.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** Returns YYYY-MM-DD for a Date in the given IANA time zone. */
export function dayInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/** Formats a timestamp as e.g. "2:14 PM" in the store's time zone. */
export function formatTimeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Formats a timestamp as e.g. "Dec 27, 2:14 PM" in the store's time zone. */
export function formatDateTimeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** The first moment of `day` in `timeZone`. That is 1:00 AM where the clock skips midnight, as in Cairo in spring. */
function startOfDay(day: string, timeZone: string): Date {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  // No place is more than 14 hours from UTC. Halve the time between until the moment is found.
  const middle = Date.parse(`${day}T00:00:00Z`);
  let before = middle - 15 * 3_600_000;
  let after = middle + 15 * 3_600_000;
  while (after - before > 1) {
    const half = Math.floor((before + after) / 2);
    if (format.format(half) >= day) after = half;
    else before = half;
  }
  return new Date(after);
}

/** Returns exact UTC bounds `[start, end)` for a calendar day in `timeZone`. */
export function dayBoundsUtc(day: string, timeZone: string): { start: string; end: string } {
  return {
    start: startOfDay(day, timeZone).toISOString(),
    end: startOfDay(shiftDay(day, 1), timeZone).toISOString(),
  };
}

/** Returns the local hour (0–23) of an ISO timestamp in `timeZone`. */
export function hourInZone(iso: string, timeZone: string): number {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hourCycle: "h23",
  }).format(new Date(iso));
  const h = Number(hourStr);
  return h === 24 ? 0 : h;
}

export type SummaryPayment = {
  id: string;
  status: "draft" | "saved" | "duplicate" | "removed";
  amount_centavos: number | null;
  provider: Provider | null;
  provider_name: string | null;
  reference_number: string | null;
  captured_at: string;
  arrived_at: string | null;
  created_by: string;
  duplicate_of: string | null;
  ai_result: unknown;
};

export type ReceiptLabelFlags = {
  edited: boolean;
  typedByHand: boolean;
};

/** Whether a person typed the receipt by hand, or changed what the AI read. */
export function receiptLabels(
  payment: Pick<SummaryPayment, "amount_centavos" | "reference_number" | "provider" | "provider_name" | "ai_result">,
): ReceiptLabelFlags {
  const ai = receiptExtractionSchema.safeParse(payment.ai_result).data;
  if (!ai || typedByHand(ai)) return { edited: false, typedByHand: true };

  const plain = (name: string | null) => (name ?? "").trim().toLowerCase();
  const edited =
    ai.amount_centavos !== payment.amount_centavos ||
    normalizeReferenceKey(ai.reference_number ?? "") !== normalizeReferenceKey(payment.reference_number ?? "") ||
    ai.provider !== payment.provider ||
    (payment.provider !== null && needsName(payment.provider) && plain(ai.provider_name) !== plain(payment.provider_name));
  return { edited, typedByHand: false };
}

export type ProviderTotal = {
  provider: Provider;
  label: string;
  total: number;
  arrived: number;
  count: number;
};

export type CashierTotal = {
  userId: string;
  name: string;
  total: number;
  count: number;
};

export type HourBar = {
  hour: number;
  /** Such as "2 PM". */
  name: string;
  /** What to write under the bar. Empty for some of them when there are many. */
  label: string;
  total: number;
  /** The same total by way to pay, without the empty ones. */
  parts: { provider: Provider; total: number }[];
  heightPct: number;
};

const twelve = (hour: number) => String(hour % 12 || 12);
const hourName = (hour: number) => `${twelve(hour)} ${hour < 12 ? "AM" : "PM"}`;

/** Summarizes a day's payments. Only `saved` entries count toward totals and charts. */
export function summarizeDay(
  payments: SummaryPayment[],
  cashierNames: Record<string, string>,
  timeZone: string,
) {
  const saved = payments.filter((p) => p.status === "saved" && p.amount_centavos != null);
  const duplicates = payments.filter((p) => p.status === "duplicate");

  let dayTotal = 0;
  let arrivedTotal = 0;
  // One person writes "BPI" and another "bpi".
  const providerMap = new Map<string, ProviderTotal>();
  const cashierMap = new Map<string, CashierTotal>();
  const hourMap = new Map<number, Map<Provider, number>>();

  for (const p of saved) {
    const amt = p.amount_centavos!;
    dayTotal += amt;
    if (p.arrived_at) arrivedTotal += amt;

    const pLabel = p.provider ? paidWith(p.provider, p.provider_name) : "Other";
    const key = pLabel.trim().toLowerCase();
    const prov = providerMap.get(key) ?? { provider: p.provider ?? "other", label: pLabel, total: 0, arrived: 0, count: 0 };
    prov.total += amt;
    if (p.arrived_at) prov.arrived += amt;
    prov.count += 1;
    providerMap.set(key, prov);

    const cName = cashierNames[p.created_by] ?? "Cashier";
    const cash = cashierMap.get(p.created_by) ?? { userId: p.created_by, name: cName, total: 0, count: 0 };
    cash.total += amt;
    cash.count += 1;
    cashierMap.set(p.created_by, cash);

    const h = hourInZone(p.captured_at, timeZone);
    const inHour = hourMap.get(h) ?? new Map<Provider, number>();
    const kind = p.provider ?? "other";
    inHour.set(kind, (inHour.get(kind) ?? 0) + amt);
    hourMap.set(h, inHour);
  }

  const byProvider = [...providerMap.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const byCashier = [...cashierMap.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  let byHour: HourBar[] = [];
  if (hourMap.size > 0) {
    const hours = [...hourMap.keys()];
    const minH = Math.min(...hours);
    const maxH = Math.max(...hours);
    const sum = (parts?: Map<Provider, number>) => [...(parts?.values() ?? [])].reduce((all, amount) => all + amount, 0);
    const maxVal = Math.max(...[...hourMap.values()].map(sum));
    // At most 8 labels fit on a phone.
    const step = Math.ceil((maxH - minH + 1) / 8);
    byHour = Array.from({ length: maxH - minH + 1 }, (_, i) => {
      const hour = minH + i;
      const inHour = hourMap.get(hour);
      const total = sum(inHour);
      // AM or PM only on the first label of each.
      const first = i === 0 || (hour >= 12 && hour - step < 12);
      return {
        hour,
        name: hourName(hour),
        label: i % step ? "" : first ? hourName(hour) : twelve(hour),
        total,
        parts: payOrder.flatMap((provider) => {
          const part = inHour?.get(provider);
          return part ? [{ provider, total: part }] : [];
        }),
        heightPct: total > 0 ? Math.max(4, Math.round((total / maxVal) * 100)) : 0,
      };
    });
  }

  return {
    dayTotal,
    arrivedTotal,
    saved,
    duplicates,
    byProvider,
    byCashier,
    byHour,
  };
}
