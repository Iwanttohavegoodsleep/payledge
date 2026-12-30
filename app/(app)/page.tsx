import { Camera, Check } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { CheckThese, type ToCheck } from "@/components/check-these";
import { DayPicker } from "@/components/day-picker";
import { KeepFresh } from "@/components/keep-fresh";
import { BlankPaper, PayDot, ReceiptThumb } from "@/components/receipt-paper";
import { ReceiptSearch } from "@/components/receipt-search";
import { SalesByHour } from "@/components/sales-by-hour";
import { buttonVariants } from "@/components/ui/button";
import { card } from "@/components/sheet";
import { ShowAll } from "@/components/show-all";
import { Unfinished } from "@/components/unfinished";
import { requireMember } from "@/lib/auth/member";
import { paidWith } from "@/lib/check";
import { readDay, summaryColumns } from "@/lib/day-receipts";
import { toPesos } from "@/lib/money";
import { formatDayLabel, isValidDay } from "@/lib/calendar";
import {
  dayBoundsUtc,
  dayInZone,
  formatDateTimeInZone,
  formatTimeInZone,
  normalizeReferenceKey,
  receiptLabels,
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

  const storeName = <h1 className="min-w-0 text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>;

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
        <div className="grid grid-cols-1 gap-6">
          <div className="flex min-h-11 items-center justify-between gap-4">
            {storeName}
            <ScanLink phone={owner} />
          </div>
          <section aria-labelledby="receipts-heading" className={`grid grid-cols-1 gap-3 ${card}`}>
            <ListHead search={<ReceiptSearch query={query} day={dayInAddress} />}>
              {results.length === 1
                ? "1 matching receipt"
                : results.length === searchLimit
                  ? `The newest ${searchLimit} matching receipts`
                  : `${results.length} matching receipts`}
            </ListHead>
            {results.length === 0 ? (
              <p className="rounded-xl bg-muted p-6 text-muted-foreground">
                No receipts match &ldquo;{query}&rdquo;. Check the reference number and try again.
              </p>
            ) : (
              <ul className="grid grid-cols-1 divide-y">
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
    <section aria-labelledby="receipts-heading" className={`grid grid-cols-1 content-start gap-3 ${card}`}>
      <ListHead search={<ReceiptSearch query="" day={dayInAddress} />}>
        {owner ? "Receipts" : "My receipts"}{" "}
        <span className="ml-0.5 text-xs font-normal tracking-normal text-muted-foreground">{payments.length}</span>
      </ListHead>
      {payments.length === 0 ? (
        <div className="grid justify-items-center gap-5 rounded-xl bg-muted px-5 py-10 text-center">
          <BlankPaper />
          <div className="grid gap-1">
            <h3 className="text-lg font-medium tracking-tight">{isToday ? "No receipts yet today" : "No receipts on this day"}</h3>
            {isToday && (
              <p className="max-w-72 text-muted-foreground">
                {owner ? "What you and your cashiers save shows up here." : "When a customer pays, take a photo of the receipt."}
              </p>
            )}
          </div>
        </div>
      ) : (
        <ShowAll
          key={day}
          rows={payments.map((item) => (
            <ReceiptRow
              key={item.id}
              payment={item}
              cashierName={owner ? nameOf(item.created_by) : undefined}
              timeLabel={formatTimeInZone(item.captured_at, timeZone)}
            />
          ))}
        />
      )}
    </section>
  );
  const days = <DayPicker day={day} today={today} />;
  const unfinished = <Unfinished userId={userId} timezone={store.timezone} />;

  if (!owner) {
    return (
      <>
        <KeepFresh />
        <div className="grid gap-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            {storeName}
            <div className="flex items-center gap-5">
              {days}
              <ScanLink phone={false} />
            </div>
          </div>
          <Board
            numbersFirst
            work={unfinished}
            list={receipts}
            numbers={
              payments.length > 0 && (
                <section aria-label="Total of the day" className="grid justify-items-center max-md:rounded-xl max-md:bg-muted max-md:px-5 max-md:pt-6 max-md:pb-8">
                  <div className="w-full max-w-sm drop-shadow-lg">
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
              )
            }
          />
        </div>
        <ScanFab />
      </>
    );
  }

  return (
    <>
      <KeepFresh />
      <div className="grid gap-10 md:gap-7">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_auto_auto]">
          <div className="flex flex-wrap items-center justify-between gap-x-4 max-md:col-span-2 md:contents">
            <div className="md:col-start-1 md:row-start-1">{storeName}</div>
            <div className="md:col-start-2 md:row-start-2">{days}</div>
          </div>
          <div className="min-w-0 md:col-start-1 md:row-start-2">
            <p className="total" data-testid="day-total">
              {toPesos(summary.dayTotal)}
            </p>
            <p className="text-muted-foreground wrap-anywhere">{subtitle}</p>
          </div>
          <div className="md:col-start-3 md:row-start-2">
            <ScanLink phone />
          </div>
        </div>

        <Board
          work={
            <>
              {unfinished}
              {/* Another day starts with its own first receipt. */}
              <CheckThese key={day} items={toCheck} more={Math.max(0, notTicked.length - checkLimit)} />
            </>
          }
          list={receipts}
          numbers={
            summary.saved.length > 0 && (
              <>
                <div className={`grid gap-6 ${card}`}>
                  <SalesByHour bars={summary.byHour} />
                  <section aria-labelledby="how-paid-heading" className="grid gap-2 border-t pt-5">
                    <h2 id="how-paid-heading" className="text-lg font-medium tracking-tight">
                      How people paid
                    </h2>
                    <ul>
                      {summary.byProvider.map((prov) => (
                        <li key={prov.label} className="flex items-baseline justify-between gap-4 py-1.5">
                          <span className="min-w-0 wrap-anywhere">
                            <PayDot provider={prov.provider} /> {prov.label}
                          </span>
                          <span className="tabular-nums">{toPesos(prov.total)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {summary.arrivedTotal === summary.dayTotal
                        ? "All of it arrived"
                        : `${toPesos(summary.dayTotal - summary.arrivedTotal)} not ticked yet`}
                    </p>
                  </section>
                </div>
                {/* With one person, the line under the total says it. */}
                {summary.byCashier.length > 1 && (
                  <section aria-labelledby="by-cashier-heading" className={`grid gap-2 ${card}`}>
                    <h2 id="by-cashier-heading" className="text-lg font-medium tracking-tight">
                      By cashier
                    </h2>
                    <ul>
                      {summary.byCashier.map((cashier) => (
                        <li key={cashier.userId} className="flex items-baseline justify-between gap-4 py-1.5">
                          <span className="min-w-0 wrap-anywhere">{cashier.name}</span>
                          <span className="tabular-nums">{toPesos(cashier.total)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )
          }
        />
      </div>
    </>
  );
}

/** The page of a day. On a computer the work and the list are on the left, and the numbers on the right. */
function Board({
  work,
  list,
  numbers,
  numbersFirst,
}: {
  work: ReactNode;
  list: ReactNode;
  numbers: ReactNode;
  /** On a phone, before the list. */
  numbersFirst?: boolean;
}) {
  const side = numbers && (
    <div className="grid grid-cols-1 content-start gap-10 md:gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">{numbers}</div>
  );
  return (
    <div className={`grid grid-cols-1 gap-10 md:gap-5 ${numbers ? "lg:grid-cols-[minmax(0,1fr)_22rem] lg:grid-rows-[auto_1fr] lg:gap-y-0" : ""}`}>
      {/* A margin and not a gap, because there may be nothing to do. */}
      <div className={`grid grid-cols-1 gap-10 empty:hidden md:gap-5 ${numbers ? "lg:mb-5" : ""}`}>{work}</div>
      {numbersFirst && side}
      <div className={numbers ? "lg:col-start-1 lg:row-start-2" : ""}>{list}</div>
      {!numbersFirst && side}
    </div>
  );
}

/** The heading of a list of receipts, with the search that belongs to it. */
function ListHead({ children, search }: { children: ReactNode; search: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h2 id="receipts-heading" className="text-lg font-medium tracking-tight">
        {children}
      </h2>
      <div className="w-full sm:w-80">{search}</div>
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
  const who = cashierName ? `${cashierName}, ${timeLabel}` : timeLabel;
  const twice = payment.status === "duplicate" && <span className="text-destructive">Used twice, not counted</span>;
  // Columns only on a wide page, and not for a search result, which has more to say.
  const columns = !reference;
  return (
    <li className="py-1">
      <Link
        href={`/scan/${payment.id}`}
        className={`-mx-3 flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none ${columns ? "xl:grid xl:grid-cols-[2rem_minmax(0,1fr)_11rem_10rem_7rem]" : ""}`}
      >
        <ReceiptThumb provider={payment.provider} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span className="text-sm font-medium text-foreground wrap-anywhere">{providerLabel}</span>
            {twice && <span className={columns ? "xl:hidden" : ""}>{twice}</span>}
            {payment.status === "removed" && <span>Removed</span>}
            {labels.edited && <span>Edited</span>}
            {labels.typedByHand && <span>Typed by hand</span>}
          </div>
          <p className={`text-xs text-muted-foreground tabular-nums ${reference ? "wrap-anywhere" : "truncate xl:hidden"}`}>
            {who}
            {reference && `, ${reference}`}
          </p>
        </div>
        {columns && (
          <>
            <span className="flex text-muted-foreground tabular-nums max-xl:hidden">
              {/* A long name is cut off, never the time. */}
              {cashierName && <span className="truncate">{cashierName}</span>}
              <span className="whitespace-pre">{cashierName ? `, ${timeLabel}` : timeLabel}</span>
            </span>
            <span className="text-xs text-muted-foreground max-xl:hidden">
              {twice ||
                (payment.arrived_at ? (
                  <span className="flex items-center gap-1.5 text-success">
                    <Check aria-hidden className="size-4" />
                    Arrived
                  </span>
                ) : (
                  // Only the owner ticks.
                  cashierName && "Not ticked yet"
                ))}
            </span>
          </>
        )}
        <span
          className={`flex items-center justify-end gap-1 whitespace-nowrap tabular-nums ${payment.status === "saved" ? "" : "text-muted-foreground"}`}
        >
          {payment.arrived_at && (
            <span className={`text-success ${columns ? "xl:hidden" : ""}`} role="img" aria-label="Arrived">
              <Check aria-hidden className="size-4" />
            </span>
          )}
          {payment.amount_centavos ? toPesos(payment.amount_centavos) : ""}
        </span>
      </Link>
    </li>
  );
}

/** A cashier's phone has the round button instead. For an owner, that would cover the buttons of the receipt to check. */
function ScanLink({ phone }: { phone: boolean }) {
  return (
    <Link href="/scan" className={buttonVariants({ className: phone ? "max-md:w-14 max-md:px-0" : "max-md:hidden" })}>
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
      className="sticky bottom-6 mt-auto grid size-16 md:hidden place-items-center self-center rounded-full bg-primary text-primary-foreground transition-colors duration-[140ms] hover:bg-[color-mix(in_oklab,var(--primary)_85%,var(--background))] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
    >
      <Camera aria-hidden className="size-7" />
    </Link>
  );
}

function ReceiptsLoading() {
  const block = "rounded-xl bg-muted md:bg-background";
  return (
    <div className="grid gap-6" aria-busy="true">
      <div className={`h-11 w-40 ${block}`} />
      <div className={`h-60 w-full ${block}`} />
      <div className={`h-40 w-full ${block}`} />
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
