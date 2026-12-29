import type { Provider } from "@/lib/check";
import { payColor } from "@/lib/pay-colors";

type Props = { provider: Provider; paidWith: string; amount: string; reference: string; note?: string };

/** The small torn receipt of design.md. The shadow sits outside, because the torn edge cuts it off. */
export function ReceiptPaper({ provider, paidWith, amount, reference, note }: Props) {
  return (
    <div className="w-52 max-w-full drop-shadow-lg">
      <dl className="torn grid gap-0.5 rounded-t-lg bg-background px-3 pt-4 pb-6 text-center text-xs text-muted-foreground tabular-nums">
        <dt className="sr-only">Paid with</dt>
        <dd className="wrap-anywhere">
          <PayDot provider={provider} /> {paidWith}
        </dd>
        <dt className="sr-only">Amount</dt>
        <dd className="mb-2 text-xl font-medium tracking-tight text-foreground">{amount}</dd>
        <dt>Reference number</dt>
        <dd className="text-foreground wrap-anywhere">{reference}</dd>
        {note && (
          <>
            <dt className="sr-only">Saved</dt>
            <dd>{note}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

/** The colour of a way to pay. Its name is always beside it. */
export function PayDot({ provider }: { provider: Provider | null }) {
  return <span aria-hidden style={payColor(provider)} className="mr-0.5 inline-block size-2 rounded-full bg-(--pay)" />;
}

/** A tiny receipt at the start of a row, printed in the colour of the way to pay. */
export function ReceiptThumb({ provider }: { provider: Provider | null }) {
  return (
    <span
      aria-hidden
      style={payColor(provider)}
      className="torn grid h-10 w-8 shrink-0 content-center justify-items-center gap-1 rounded-t-[5px] bg-[color-mix(in_oklab,var(--pay)_14%,var(--background))] pb-1 [--tooth:2.667px]"
    >
      <span className="h-0.5 w-2.5 rounded-full bg-(--pay) opacity-45" />
      <span className="h-1 w-5 rounded-full bg-(--pay)" />
      <span className="h-0.5 w-4 rounded-full bg-(--pay) opacity-45" />
    </span>
  );
}

/** An empty receipt, for a page with nothing on it yet. */
export function BlankPaper() {
  return (
    <div aria-hidden className="w-24 -rotate-3 drop-shadow-lg">
      <div className="torn grid h-30 content-center justify-items-center gap-2 rounded-t-lg bg-background pb-2">
        <span className="h-1 w-7 rounded-full bg-border" />
        <span className="h-2 w-14 rounded-full bg-faint" />
        <span className="h-1 w-10 rounded-full bg-border" />
        <span className="h-1 w-12 rounded-full bg-border" />
      </div>
    </div>
  );
}
