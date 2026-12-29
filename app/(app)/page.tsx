import { Camera, Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { CheckThese, type ToCheck } from "@/components/check-these";
import { KeepFresh } from "@/components/keep-fresh";
import { BlankPaper, PayDot, ReceiptThumb } from "@/components/receipt-paper";
import { ReceiptSearch } from "@/components/receipt-search";
import { SalesByHour } from "@/components/sales-by-hour";
import { buttonVariants } from "@/components/ui/button";
import { Unfinished } from "@/components/unfinished";
import { requireMember } from "@/lib/auth/member";
import { paidWith } from "@/lib/check";
import { readDay, summaryColumns } from "@/lib/day-receipts";
import { toPesos } from "@/lib/money";
import { payColor } from "@/lib/pay-colors";
import {
  dayBoundsUtc,
  dayInZone,
  formatDateTimeInZone,
  formatDayLabel,
  formatTimeInZone,
  isValidDay,
  normalizeReferenceKey,
  receiptLabels,
  shiftDay,
  summarizeDay,
  type SummaryPayment,
} from "@/lib/receipt-summary";
import { createClient } from "@/lib/supabase/server";

const searchLimit = 50;
/** More than this makes a long list to get past. The rest follows when these are done. */
const checkLimit = 5;

type SearchParams = { day?: string | string[]; q?: string | string[] };
const firstParam = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

async function ReceiptsHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId, name, role, store } = await requireMember();
  const owner = role === "owner";
  const supabase = await createClient();
  const params = await searchParams;

  const { data: members, error: membersError } = await supabase
    .from("store_members")
    .select("user_id, display_name")
    .eq("store_id", store.id);
  if (membersError) throw new Error(`Could not load store members: ${membersError.code}`);

  const timeZone = store.timezone;
  const cashierNames: Record<string, string> = {};
  for (const m of members ?? []) cashierNames[m.user_id] = m.display_name;

  const today = dayInZone(new Date(), timeZone);
  const rawDay = firstParam(params.day);
  const day = rawDay && isValidDay(rawDay) && rawDay <= today ? rawDay : today;
  // No day in the address for today, or the page would stay on it after midnight.
  const dayInAddress = day === today ? undefined : day;
  const query = firstParam(params.q);
  const refKey = normalizeReferenceKey(query);

  if (query) {
    const matches = refKey
      ? await supabase
          .from("payments")
          .select(summaryColumns)
          .ilike("reference_key", `%${refKey}%`)
          .in("status", ["saved", "duplicate", "removed"])
          .order("captured_at", { ascending: false })
          .limit(searchLimit)
      : { data: [], error: null };
    if (matches.error) throw new Error(`Could not search receipts: ${matches.error.code}`);
    const results = (matches.data ?? []) as SummaryPayment[];

    return (
      <>
        <KeepFresh />
        <div className="mb-6 grid grid-cols-1 gap-6">
          <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <ReceiptSearch query={query} day={dayInAddress} />
            </div>
            {owner && <ScanLink />}
          </div>
          <section className="grid grid-cols-1 gap-3">
            <h2 className="text-base font-medium">
              {results.length === 1
                ? "1 matching receipt"
                : results.length === searchLimit
                  ? `The newest ${searchLimit} matching receipts`
                  : `${results.length} matching receipts`}
            </h2>
            {results.length === 0 ? (
              <p className="rounded-xl bg-muted p-6 text-muted-foreground">
                No receipts match &ldquo;{query}&rdquo;. Check the reference number and try again.
              </p>
            ) : (
              <ul className="grid grid-cols-1 gap-1">
                {results.map((item) => (
                  <ReceiptRow
                    key={item.id}
                    payment={item}
                    cashierName={cashierNames[item.created_by] ?? "Cashier"}
                    timeLabel={formatDateTimeInZone(item.captured_at, timeZone)}
                    reference={item.reference_number}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
        {!owner && <ScanFab />}
      </>
    );
  }

  const { start, end } = dayBoundsUtc(day, timeZone);
  const payments = await readDay(supabase, start, end);
  const summary = summarizeDay(payments, cashierNames, timeZone);

  const firstIds = [...new Set(summary.duplicates.map((d) => d.duplicate_of).filter((id): id is string => Boolean(id)))];
  const firstMap = new Map<string, SummaryPayment>();
  if (firstIds.length > 0) {
    const { data: firstRows, error: firstError } = await supabase
      .from("payments")
      .select(summaryColumns)
      .in("id", firstIds);
    if (firstError) throw new Error(`Could not load original receipts: ${firstError.code}`);
    for (const row of (firstRows ?? []) as SummaryPayment[]) firstMap.set(row.id, row);
  }

  const isToday = day === today;
  const savedByNames = summary.byCashier.map((c) => c.name);
  const subtitle =
    summary.saved.length === 0
      ? "Nothing saved"
      : savedByNames.length === 1
        ? `saved by ${savedByNames[0]}`
        : `saved by ${savedByNames.slice(0, -1).join(", ")} and ${savedByNames[savedByNames.length - 1]}`;

  const nameOf = (userId: string) => cashierNames[userId] ?? "Cashier";
  // The newest used-twice receipts first, then the payments that wait longest.
  const notTicked = owner ? summary.saved.filter((p) => !p.arrived_at).reverse() : [];
  // Only the payments have a limit. A used-twice receipt can't be ticked away, so a few would block the rest for good.
  const waiting = owner ? [...summary.duplicates, ...notTicked.slice(0, checkLimit)] : [];
  const toCheck = waiting.flatMap((p): ToCheck[] => {
    if (!p.provider || !p.amount_centavos) return [];
    const first = p.duplicate_of ? firstMap.get(p.duplicate_of) : undefined;
    return [
      {
        id: p.id,
        provider: p.provider,
        paidWith: paidWith(p.provider, p.provider_name),
        amount: toPesos(p.amount_centavos),
        reference: p.reference_number ?? "",
        saved: `${nameOf(p.created_by)}, ${formatTimeInZone(p.captured_at, timeZone)}`,
        twice:
          p.status === "duplicate"
            ? {
                firstId: first?.id ?? null,
                first: first
                  ? `${nameOf(first.created_by)} saved it first, ${formatDateTimeInZone(first.captured_at, timeZone)}.${first.status === "removed" ? " That one was removed later." : ""}`
                  : "It was saved before.",
              }
            : undefined,
      },
    ];
  });

  const receipts = (
    <section aria-labelledby="latest-receipts-heading" className="grid grid-cols-1 content-start gap-2">
      <h2 id="latest-receipts-heading" className="text-lg font-medium tracking-tight">
        {owner ? "Receipts" : "My receipts"}{" "}
        <span className="ml-0.5 text-xs font-normal tracking-normal text-muted-foreground">{payments.length}</span>
      </h2>
      <ul className="grid grid-cols-1 gap-1">
        {payments.map((item) => (
          <ReceiptRow
            key={item.id}
            payment={item}
            cashierName={owner ? nameOf(item.created_by) : undefined}
            timeLabel={formatTimeInZone(item.captured_at, timeZone)}
          />
        ))}
      </ul>
    </section>
  );
  const days = <DayNav day={day} today={today} />;
  const search = <ReceiptSearch query="" day={dayInAddress} />;
  const unfinished = <Unfinished userId={userId} timezone={store.timezone} />;
  const empty = payments.length === 0 && (
    <section className="grid justify-items-center gap-5 rounded-xl bg-muted px-5 py-10 text-center">
      <BlankPaper />
      <div className="grid gap-1">
        <h2 className="text-lg font-medium tracking-tight">{isToday ? "No receipts yet today" : "No receipts on this day"}</h2>
        {isToday && (
          <p className="max-w-72 text-muted-foreground">
            {owner ? "What you and your cashiers save shows up here." : "When a customer pays, take a photo of the receipt."}
          </p>
        )}
      </div>
    </section>
  );

  if (!owner) {
    return (
      <>
        <KeepFresh />
        <div className="mx-auto mb-6 grid w-full max-w-xl gap-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
            {days}
          </div>
          {unfinished}
          {empty || (
            <>
              <section aria-label="Total of the day" className="grid justify-items-center rounded-xl bg-muted px-5 pt-6 pb-8">
                <div className="w-full max-w-xs drop-shadow-lg">
                  <div className="torn rounded-t-lg bg-background px-5 pt-5 pb-7">
                    <p className="text-center font-medium wrap-anywhere">{name}</p>
                    <p className="mb-3 text-center text-xs text-muted-foreground">{formatDayLabel(day)}</p>
                    <dl>
                      {summary.byProvider.map((prov) => (
                        <div key={prov.label} className="flex justify-between gap-4 py-1 tabular-nums">
                          <dt className="min-w-0 wrap-anywhere">
                            <PayDot provider={prov.provider} /> {prov.label}
                          </dt>
                          <dd>{toPesos(prov.total)}</dd>
                        </div>
                      ))}
                      <div className="mt-2 flex items-baseline justify-between gap-4 border-t border-dashed border-faint pt-3 text-xl font-medium tracking-tight tabular-nums">
                        <dt>Total</dt>
                        <dd data-testid="day-total">{toPesos(summary.dayTotal)}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </section>
              {receipts}
            </>
          )}
          {search}
        </div>
        <ScanFab />
      </>
    );
  }

  return (
    <>
      <KeepFresh />
      <div className="mb-6 grid gap-9">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8">
          <div className="grid content-start gap-1">
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
              <div className="md:hidden">{days}</div>
            </div>
            <p className="total" data-testid="day-total">
              {toPesos(summary.dayTotal)}
            </p>
            <p className="text-muted-foreground wrap-anywhere">{subtitle}</p>
          </div>
          <div className="grid content-start gap-3">
            <div className="justify-self-end max-md:hidden">{days}</div>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 md:w-72">{search}</div>
              <ScanLink />
            </div>
          </div>
        </div>

        {unfinished}
        {empty || (
          <>
            <SalesByHour bars={summary.byHour} />
            {/* Another day starts with its own first receipt. */}
            <CheckThese key={day} items={toCheck} more={Math.max(0, notTicked.length - checkLimit)} />
            <div className="grid gap-9 md:grid-cols-2 md:gap-8">
              {receipts}
              <div className="grid content-start gap-9">
                {summary.byProvider.length > 0 && (
                  <section aria-labelledby="how-paid-heading" className="grid gap-3">
                    <h2 id="how-paid-heading" className="text-lg font-medium tracking-tight">
                      How people paid
                    </h2>
                    <div className="grid gap-4">
                      {summary.byProvider.map((prov) => {
                        const notArrived = prov.total - prov.arrived;
                        return (
                          <div key={prov.label} style={payColor(prov.provider)} className="grid gap-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="min-w-0 wrap-anywhere">
                                <PayDot provider={prov.provider} /> {prov.label}
                              </span>
                              <span className="tabular-nums">{toPesos(prov.total)}</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-[color-mix(in_oklab,var(--pay)_18%,var(--background))]">
                              <div className="h-full rounded-full bg-(--pay)" style={{ width: `${(prov.arrived / prov.total) * 100}%` }} />
                            </div>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {notArrived === 0 ? "All arrived" : `${toPesos(notArrived)} not ticked yet`}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
                {summary.byCashier.length > 0 && (
                  <section aria-labelledby="by-cashier-heading" className="grid gap-3">
                    <h2 id="by-cashier-heading" className="text-lg font-medium tracking-tight">
                      By cashier
                    </h2>
                    <div className="grid gap-2">
                      {summary.byCashier.map((cashier) => (
                        <div key={cashier.userId} className="flex items-center justify-between gap-2">
                          <span className="truncate">{cashier.name}</span>
                          <span className="tabular-nums">{toPesos(cashier.total)}</span>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </>
  );
}

function DayNav({ day, today }: { day: string; today: string }) {
  const next = shiftDay(day, 1);
  const arrow =
    "grid size-11 place-items-center rounded-full text-foreground transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none";
  return (
    <div className="-mr-3 flex items-center whitespace-nowrap">
      <Link href={`/?day=${shiftDay(day, -1)}`} aria-label="Day before" className={arrow}>
        <ChevronLeft aria-hidden className="size-5" />
      </Link>
      <span className="min-w-24 text-center tabular-nums">
        {day === today ? formatDayLabel(day).replace(/^\w+/, "Today") : formatDayLabel(day)}
      </span>
      {day === today ? (
        <span aria-label="Next day" aria-disabled="true" className="grid size-11 place-items-center text-muted-foreground/50">
          <ChevronRight aria-hidden className="size-5" />
        </span>
      ) : (
        <Link href={next === today ? "/" : `/?day=${next}`} aria-label="Next day" className={arrow}>
          <ChevronRight aria-hidden className="size-5" />
        </Link>
      )}
    </div>
  );
}

function ReceiptRow({
  payment,
  cashierName,
  timeLabel,
  reference,
}: {
  payment: SummaryPayment;
  /** Not for a cashier, who sees only their own. */
  cashierName?: string;
  timeLabel: string;
  /** Only in search results. */
  reference?: string | null;
}) {
  const providerLabel = payment.provider ? paidWith(payment.provider, payment.provider_name) : "Receipt";
  const labels = receiptLabels(payment);
  return (
    <li>
      <Link
        href={`/scan/${payment.id}`}
        className="-mx-3 flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        <ReceiptThumb provider={payment.provider} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium wrap-anywhere">{providerLabel}</span>
            {payment.status === "duplicate" && <span className="text-xs text-destructive">Used twice, not counted</span>}
            {payment.status === "removed" && <span className="text-xs text-muted-foreground">Removed</span>}
            {labels.edited && <span className="text-xs text-muted-foreground">Edited</span>}
            {labels.typedByHand && <span className="text-xs text-muted-foreground">Typed by hand</span>}
          </div>
          <p className={`text-xs text-muted-foreground tabular-nums ${reference ? "wrap-anywhere" : "truncate"}`}>
            {cashierName ? `${cashierName}, ${timeLabel}` : timeLabel}
            {reference && `, ${reference}`}
          </p>
        </div>
        <span className={`flex items-center gap-1 whitespace-nowrap tabular-nums ${payment.status === "saved" ? "" : "text-muted-foreground"}`}>
          {payment.arrived_at && (
            <span className="text-success" role="img" aria-label="Arrived">
              <Check aria-hidden className="size-4" />
            </span>
          )}
          {payment.amount_centavos ? toPesos(payment.amount_centavos) : ""}
        </span>
      </Link>
    </li>
  );
}

/** For the owner. The round button of a cashier would cover the buttons of the receipt to check. */
function ScanLink() {
  return (
    <Link href="/scan" className={buttonVariants({ className: "max-md:w-14 max-md:px-0" })}>
      <Camera aria-hidden className="max-md:size-5" />
      <span className="max-md:sr-only">Scan a receipt</span>
    </Link>
  );
}

function ScanFab() {
  return (
    <Link
      href="/scan"
      aria-label="Scan a receipt"
      className="sticky bottom-6 mt-auto grid size-16 place-items-center self-center rounded-full bg-primary text-primary-foreground transition-colors duration-[140ms] hover:bg-[color-mix(in_oklab,var(--primary)_85%,var(--background))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
    >
      <Camera aria-hidden className="size-7" />
    </Link>
  );
}

function ReceiptsLoading() {
  return (
    <div className="grid gap-6" aria-busy="true">
      <div className="h-10 w-40 rounded-lg bg-muted" />
      <div className="h-11 w-full rounded-lg bg-muted" />
      <div className="h-28 w-full rounded-xl bg-muted" />
    </div>
  );
}

export default function HomePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return (
    <Suspense fallback={<ReceiptsLoading />}>
      <ReceiptsHome searchParams={searchParams} />
    </Suspense>
  );
}
