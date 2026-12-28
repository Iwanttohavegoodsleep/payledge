/** The small torn receipt of design.md. The shadow sits outside, because the torn edge cuts it off. */
export function ReceiptPaper({ paidWith, amount, reference }: { paidWith: string; amount: string; reference: string }) {
  return (
    <div className="w-52 drop-shadow-lg">
      <dl className="torn grid gap-0.5 rounded-t-lg bg-background px-3 pt-4 pb-6 text-center text-xs text-muted-foreground tabular-nums">
        <dt className="sr-only">Paid with</dt>
        <dd className="wrap-anywhere">{paidWith}</dd>
        <dt className="sr-only">Amount</dt>
        <dd className="mb-2 text-xl font-medium tracking-tight text-foreground">{amount}</dd>
        <dt>Reference number</dt>
        <dd className="text-foreground wrap-anywhere">{reference}</dd>
      </dl>
    </div>
  );
}
