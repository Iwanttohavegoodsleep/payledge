import { needsName, paidWith, type Provider } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { typedByHand } from "@/lib/reading";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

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

/** Validates a YYYY-MM-DD string (checks real calendar date). */
export function isValidDay(day: string): boolean {
  if (!DAY_RE.test(day)) return false;
  const [y, m, d] = day.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() === m - 1 && check.getUTCDate() === d;
}

/** Moves a YYYY-MM-DD calendar date by `delta` days. */
export function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = String(shifted.getUTCFullYear()).padStart(4, "0");
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

/** Formats a YYYY-MM-DD date as e.g. "Sun, Dec 27". */
export function formatDayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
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

/** Returns the UTC ISO timestamp for 00:00:00 of `day` in `timeZone`. */
function midnightUtc(day: string, timeZone: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  // Start with UTC midnight and iteratively adjust by the local offset at that instant.
  let guess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let i = 0; i < 3; i++) {
    const parts = Object.fromEntries(fmt.formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
    const localAsUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour === "24" ? 0 : parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    const desired = Date.UTC(y, m - 1, d, 0, 0, 0);
    const diff = desired - localAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return new Date(guess);
}

/** Returns exact UTC bounds `[start, end)` for a calendar day in `timeZone`. */
export function dayBoundsUtc(day: string, timeZone: string): { start: string; end: string } {
  return {
    start: midnightUtc(day, timeZone).toISOString(),
    end: midnightUtc(shiftDay(day, 1), timeZone).toISOString(),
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
  label: string;
  total: number;
  heightPct: number;
};

function formatHourLabel(hour: number, showMeridiem: boolean): string {
  const suffix = hour < 12 ? "AM" : "PM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return showMeridiem ? `${h12} ${suffix}` : String(h12);
}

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
  const providerMap = new Map<string, ProviderTotal>();
  const cashierMap = new Map<string, CashierTotal>();
  const hourMap = new Map<number, number>();

  for (const p of saved) {
    const amt = p.amount_centavos!;
    dayTotal += amt;
    if (p.arrived_at) arrivedTotal += amt;

    const pLabel = p.provider ? paidWith(p.provider, p.provider_name) : "Other";
    const prov = providerMap.get(pLabel) ?? { label: pLabel, total: 0, arrived: 0, count: 0 };
    prov.total += amt;
    if (p.arrived_at) prov.arrived += amt;
    prov.count += 1;
    providerMap.set(pLabel, prov);

    const cName = cashierNames[p.created_by] ?? "Cashier";
    const cash = cashierMap.get(p.created_by) ?? { userId: p.created_by, name: cName, total: 0, count: 0 };
    cash.total += amt;
    cash.count += 1;
    cashierMap.set(p.created_by, cash);

    const h = hourInZone(p.captured_at, timeZone);
    hourMap.set(h, (hourMap.get(h) ?? 0) + amt);
  }

  const byProvider = [...providerMap.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label));
  const byCashier = [...cashierMap.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  let byHour: HourBar[] = [];
  if (hourMap.size > 0) {
    const hours = [...hourMap.keys()];
    const minH = Math.min(...hours);
    const maxH = Math.max(...hours);
    const maxVal = Math.max(...hourMap.values());
    byHour = [];
    for (let h = minH; h <= maxH; h++) {
      const total = hourMap.get(h) ?? 0;
      const showMeridiem = h === minH || h === 12 || h === 0;
      byHour.push({
        hour: h,
        label: formatHourLabel(h, showMeridiem),
        total,
        heightPct: maxVal > 0 && total > 0 ? Math.max(12, Math.round((total / maxVal) * 100)) : 0,
      });
    }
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
