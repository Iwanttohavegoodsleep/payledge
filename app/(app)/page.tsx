import { Camera, Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { OwnerNav } from "@/components/owner-nav";
import { ReceiptSearch } from "@/components/receipt-search";
import { Unfinished } from "@/components/unfinished";
import { requireMember } from "@/lib/auth/member";
import { paidWith, type Provider } from "@/lib/check";
import { toPesos } from "@/lib/money";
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

type SearchParams = { day?: string | string[]; q?: string | string[] };
const firstParam = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

async function ReceiptsHome({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId, name, role, store } = await requireMember();
  const owner = role === "owner";
  const supabase = await createClient();
  const params = await searchParams;

  const [{ data: storeRow, error: storeError }, { data: members, error: membersError }] = await Promise.all([
    supabase.from("stores").select("timezone").eq("id", store.id).maybeSingle(),
    supabase.from("store_members").select("user_id, display_name").eq("store_id", store.id),
  ]);
  if (storeError) throw new Error(`Could not load store settings: ${storeError.code}`);
  if (membersError) throw new Error(`Could not load store members: ${membersError.code}`);

  const timeZone = storeRow?.timezone ?? "Asia/Manila";
  const cashierNames: Record<string, string> = {};
  for (const m of members ?? []) cashierNames[m.user_id] = m.display_name;

  const today = dayInZone(new Date(), timeZone);
  const rawDay = firstParam(params.day);
  const day = rawDay && isValidDay(rawDay) && rawDay <= today ? rawDay : today;
  const query = firstParam(params.q);
  const refKey = normalizeReferenceKey(query);

  if (query) {
    const matches = refKey
      ? await supabase
          .from("payments")
          .select("id, status, amount_centavos, provider, provider_name, reference_number, captured_at, arrived_at, created_by, duplicate_of, ai_result")
          .ilike("reference_key", `%${refKey}%`)
          .in("status", ["saved", "duplicate", "removed"])
          .order("captured_at", { ascending: false })
          .limit(50)
      : { data: [], error: null };
    if (matches.error) throw new Error(`Could not search receipts: ${matches.error.code}`);
    const results = (matches.data ?? []) as SummaryPayment[];

    return (
      <>
        {owner && <OwnerNav current="/" />}
        <div className="grid gap-6">
          <div className="grid gap-1.5">
            {!owner && <p className="text-muted-foreground wrap-anywhere">{name}</p>}
            <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
          </div>
          <ReceiptSearch query={query} day={day} />
          <section className="grid gap-3">
            <h2 className="text-base font-medium">
              {results.length === 1 ? "1 matching receipt" : `${results.length} matching receipts`}
            </h2>
            {results.length === 0 ? (
              <p className="rounded-xl bg-muted p-6 text-muted-foreground">
                No receipts match &ldquo;{query}&rdquo;. Check the reference number and try again.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {results.map((item) => (
                  <ReceiptRow
                    key={item.id}
                    payment={item}
                    cashierName={cashierNames[item.created_by] ?? "Cashier"}
                    timeLabel={formatDateTimeInZone(item.captured_at, timeZone)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
        <ScanFab />
      </>
    );
  }

  const { start, end } = dayBoundsUtc(day, timeZone);
  const { data: dayRows, error: dayError } = await supabase
    .from("payments")
    .select("id, status, amount_centavos, provider, provider_name, reference_number, captured_at, arrived_at, created_by, duplicate_of, ai_result")
    .gte("captured_at", start)
    .lt("captured_at", end)
    .in("status", ["saved", "duplicate"])
    .order("captured_at", { ascending: false });
  if (dayError) throw new Error(`Could not load receipts: ${dayError.code}`);

  const payments = (dayRows ?? []) as SummaryPayment[];
  const summary = summarizeDay(payments, cashierNames, timeZone);

  const firstIds = [...new Set(summary.duplicates.map((d) => d.duplicate_of).filter((id): id is string => Boolean(id)))];
  const firstMap = new Map<string, SummaryPayment>();
  if (firstIds.length > 0) {
    const { data: firstRows, error: firstError } = await supabase
      .from("payments")
      .select("id, status, amount_centavos, provider, provider_name, reference_number, captured_at, arrived_at, created_by, duplicate_of, ai_result")
      .in("id", firstIds);
    if (firstError) throw new Error(`Could not load original receipts: ${firstError.code}`);
    for (const row of (firstRows ?? []) as SummaryPayment[]) firstMap.set(row.id, row);
  }

  const prevDay = shiftDay(day, -1);
  const nextDay = shiftDay(day, 1);
  const isToday = day === today;
  const savedByNames = summary.byCashier.map((c) => c.name);
  const subtitle =
    summary.saved.length === 0
      ? "No receipts saved on this day"
      : savedByNames.length === 1
        ? `saved by ${savedByNames[0]}`
        : `saved by ${savedByNames.slice(0, -1).join(", ")} and ${savedByNames[savedByNames.length - 1]}`;

  return (
    <>
      {owner && <OwnerNav current="/" />}
      <div className="grid gap-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="grid gap-1">
            {!owner && <p className="text-muted-foreground wrap-anywhere">{name}</p>}
            <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
            <p className="total mt-1" data-testid="day-total">
              {toPesos(summary.dayTotal)}
            </p>
            <p className="text-muted-foreground">{subtitle}</p>
          </div>
          <div className="flex items-center gap-1 whitespace-nowrap">
            <Link
              href={`/?day=${prevDay}`}
              aria-label="Day before"
              className="grid size-11 place-items-center rounded-full text-foreground transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
            >
              <ChevronLeft aria-hidden className="size-5" />
            </Link>
            <span className="min-w-28 text-center tabular-nums">{formatDayLabel(day)}</span>
            {isToday ? (
              <span aria-label="Next day" aria-disabled="true" className="grid size-11 place-items-center text-muted-foreground/50">
                <ChevronRight aria-hidden className="size-5" />
              </span>
            ) : (
              <Link
                href={`/?day=${nextDay}`}
                aria-label="Next day"
                className="grid size-11 place-items-center rounded-full text-foreground transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
              >
                <ChevronRight aria-hidden className="size-5" />
              </Link>
            )}
          </div>
        </div>

        <ReceiptSearch query="" day={day} />

        <Unfinished userId={userId} timezone={store.timezone} />

        {summary.byHour.length > 0 && (
          <section aria-label="Sales by hour" className="grid gap-2">
            <div
              role="img"
              aria-label={`Sales by hour from ${summary.byHour[0].label} to ${summary.byHour[summary.byHour.length - 1].label}`}
              className="grid items-end gap-2.5"
              style={{ gridTemplateColumns: `repeat(${summary.byHour.length}, minmax(0, 1fr))` }}
            >
              {summary.byHour.map((bar) => (
                <div key={bar.hour} className="grid justify-items-center gap-1.5">
                  <div className="flex h-24 w-full max-w-11 items-end">
                    <div
                      className="w-full rounded-lg bg-bar"
                      style={{ height: `${bar.heightPct}%` }}
                      title={`${bar.label}: ${toPesos(bar.total)}`}
                    />
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">{bar.label}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {summary.duplicates.length > 0 && (
          <section aria-labelledby="duplicates-heading" className="grid gap-3">
            <h2 id="duplicates-heading" className="text-lg font-medium tracking-tight">
              Used twice
            </h2>
            <div className="grid gap-3">
              {summary.duplicates.map((dup) => {
                const first = dup.duplicate_of ? firstMap.get(dup.duplicate_of) : undefined;
                const dupProvider = dup.provider ? paidWith(dup.provider, dup.provider_name) : "Receipt";
                return (
                  <div key={dup.id} className="grid gap-3 rounded-xl bg-muted p-4 md:grid-cols-2">
                    <Link
                      href={`/scan/${dup.id}`}
                      className="grid gap-1 rounded-lg bg-background p-3.5 transition-colors duration-[140ms] hover:bg-background/80 focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
                    >
                      <span className="text-xs text-destructive">Used twice</span>
                      <span className="font-medium tabular-nums">
                        {dupProvider} {dup.amount_centavos ? toPesos(dup.amount_centavos) : ""}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {dup.reference_number}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {cashierNames[dup.created_by] ?? "Cashier"}, {formatTimeInZone(dup.captured_at, timeZone)}
                      </span>
                    </Link>
                    {first ? (
                      <Link
                        href={`/scan/${first.id}`}
                        className="grid gap-1 rounded-lg bg-background p-3.5 transition-colors duration-[140ms] hover:bg-background/80 focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
                      >
                        <span className="text-xs text-muted-foreground">First entry</span>
                        <span className="font-medium tabular-nums">
                          {first.provider ? paidWith(first.provider, first.provider_name) : "Receipt"}{" "}
                          {first.amount_centavos ? toPesos(first.amount_centavos) : ""}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {first.reference_number}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {cashierNames[first.created_by] ?? "Cashier"}, {formatDateTimeInZone(first.captured_at, timeZone)}
                        </span>
                      </Link>
                    ) : (
                      <div className="grid content-center rounded-lg bg-background/60 p-3.5 text-xs text-muted-foreground">
                        First entry was saved by another member.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid gap-8 md:grid-cols-2">
          <div className="grid content-start gap-8">
            <section aria-labelledby="how-paid-heading" className="grid gap-3">
              <h2 id="how-paid-heading" className="text-lg font-medium tracking-tight">
                How people paid
              </h2>
              {summary.byProvider.length === 0 ? (
                <p className="text-muted-foreground">No saved payments on this day.</p>
              ) : (
                <div className="grid gap-3">
                  {summary.byProvider.map((prov) => {
                    const arrivedPct = prov.total > 0 ? Math.round((prov.arrived / prov.total) * 100) : 0;
                    const notArrived = prov.total - prov.arrived;
                    return (
                      <div key={prov.label} className="grid gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span>{prov.label}</span>
                          <span className="tabular-nums">{toPesos(prov.total)}</span>
                        </div>
                        {owner && (
                          <>
                            <div className="h-1 overflow-hidden rounded-full bg-border">
                              <div className="h-1 rounded-full bg-foreground" style={{ width: `${arrivedPct}%` }} />
                            </div>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {notArrived === 0 ? "All arrived" : `${toPesos(notArrived)} not ticked yet`}
                            </p>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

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

          <section aria-labelledby="latest-receipts-heading" className="grid content-start gap-3">
            <h2 id="latest-receipts-heading" className="text-lg font-medium tracking-tight">
              Receipts
            </h2>
            {summary.saved.length === 0 ? (
              <p className="rounded-xl bg-muted p-6 text-muted-foreground">
                No receipts saved on this day. Scan a receipt to add one.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {summary.saved.map((item) => (
                  <ReceiptRow
                    key={item.id}
                    payment={item}
                    cashierName={cashierNames[item.created_by] ?? "Cashier"}
                    timeLabel={formatTimeInZone(item.captured_at, timeZone)}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
      <ScanFab />
    </>
  );
}

function ReceiptRow({
  payment,
  cashierName,
  timeLabel,
}: {
  payment: SummaryPayment;
  cashierName: string;
  timeLabel: string;
}) {
  const providerLabel = payment.provider ? paidWith(payment.provider as Provider, payment.provider_name) : "Receipt";
  const labels = receiptLabels(payment);
  return (
    <li>
      <Link
        href={`/scan/${payment.id}`}
        className="flex min-h-14 items-center justify-between gap-3 rounded-lg py-2.5 transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{providerLabel}</span>
            {payment.status === "duplicate" && <span className="text-xs text-destructive">Used twice</span>}
            {payment.status === "removed" && <span className="text-xs text-muted-foreground">Removed</span>}
            {labels.edited && <span className="text-xs text-muted-foreground">Edited</span>}
            {labels.typedByHand && <span className="text-xs text-muted-foreground">Typed by hand</span>}
          </div>
          <p className="truncate text-xs text-muted-foreground tabular-nums">
            {cashierName}, {timeLabel}
            {payment.reference_number ? ` — ${payment.reference_number}` : ""}
          </p>
        </div>
        <span className="flex items-center gap-1 whitespace-nowrap tabular-nums">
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

function ScanFab() {
  return (
    <Link
      href="/scan"
      aria-label="Scan a receipt"
      className="sticky bottom-6 mt-auto grid size-16 place-items-center self-center rounded-full bg-primary text-primary-foreground transition-colors duration-[140ms] hover:bg-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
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
