import { toPesos } from "@/lib/money";
import { payColor, payKinds, payOrder } from "@/lib/pay-colors";
import type { HourBar } from "@/lib/receipt-summary";

/** Short enough to fit over a bar on a phone, such as ₱850 or ₱12.5K. */
const short = (centavos: number) =>
  `₱${new Intl.NumberFormat("en-US", centavos < 1_000_000 ? { maximumFractionDigits: 0 } : { notation: "compact", maximumFractionDigits: 1 }).format(centavos / 100)}`;

/** The day's sales as one bar for each hour, in the colours of the ways to pay. */
export function SalesByHour({ bars }: { bars: HourBar[] }) {
  const withSales = bars.filter(({ total }) => total > 0);
  if (withSales.length === 0) return null;
  const busiest = withSales.reduce((most, bar) => (bar.total > most.total ? bar : most));
  const kinds = payOrder.filter((kind) => withSales.some(({ parts }) => parts.some(({ provider }) => provider === kind)));
  const columns = { gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` };

  return (
    <section aria-labelledby="by-hour-heading" className="grid gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="by-hour-heading" className="text-lg font-medium tracking-tight">
          Sales by hour
        </h2>
        {withSales.length > 1 && <p className="text-xs text-muted-foreground">Most at {busiest.name}</p>}
      </div>
      {/* One bar has nothing to compare with, and looks like a page that is still loading. */}
      {withSales.length === 1 ? (
        <p className="text-muted-foreground">
          All of it came in at {busiest.name}. The chart shows once there are sales in another hour.
        </p>
      ) : (
        <>
          <div
            role="img"
            aria-label={`Sales by hour: ${withSales.map(({ name, total }) => `${name} ${toPesos(total)}`).join(", ")}`}
          >
            <div className={`grid items-end border-b ${bars.length > 8 ? "gap-1" : "gap-2"}`} style={columns}>
              {bars.map((bar) => (
                <div
                  key={bar.hour}
                  title={[`${bar.name}: ${toPesos(bar.total)}`, ...bar.parts.map(({ provider, total }) => `${payKinds[provider]} ${toPesos(total)}`)].join("\n")}
                  className="flex h-34 min-w-0 flex-col items-center justify-end gap-1"
                >
                  {bar.total > 0 && (bars.length <= 8 || bar === busiest) && (
                    <span className="text-xs whitespace-nowrap tabular-nums">{short(bar.total)}</span>
                  )}
                  {/* The rest of the height is for the amount above it. */}
                  <div
                    data-bar
                    className="flex w-full max-w-7 shrink-0 flex-col-reverse gap-0.5 overflow-hidden rounded-t"
                    style={{ height: `${bar.heightPct * 0.8}%` }}
                  >
                    {bar.parts.map(({ provider, total }) => (
                      <div key={provider} className="min-h-0.5 basis-0 bg-(--pay)" style={{ ...payColor(provider), flexGrow: total }} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className={`grid pt-1.5 ${bars.length > 8 ? "gap-1" : "gap-2"}`} style={columns}>
              {bars.map((bar) => (
                <span key={bar.hour} className="flex h-4 justify-center text-xs whitespace-nowrap text-muted-foreground tabular-nums">
                  {bar.label}
                </span>
              ))}
            </div>
          </div>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {kinds.map((kind) => (
              <li key={kind} className="flex items-center gap-1.5">
                <span aria-hidden style={payColor(kind)} className="size-2.5 rounded-[3px] bg-(--pay)" />
                {payKinds[kind]}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
