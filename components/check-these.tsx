"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { removePayment, setArrived } from "@/app/(app)/scan/actions";
import { OwnerReceiptActions } from "@/components/owner-receipt-actions";
import { ReceiptPaper, ReceiptThumb } from "@/components/receipt-paper";
import { buttonVariants } from "@/components/ui/button";
import type { Provider } from "@/lib/check";

export type ToCheck = {
  id: string;
  provider: Provider;
  paidWith: string;
  amount: string;
  reference: string;
  /** Who saved it and when, such as "Leo, 11:05 AM". */
  saved: string;
  /** Only for a receipt that was used twice. */
  twice?: { firstId: string | null; first: string };
};

/** What the owner still has to look at, each beside its receipt and its decision. */
export function CheckThese({ items, more }: { items: ToCheck[]; more: number }) {
  const [chosen, setChosen] = useState<string | undefined>(items[0]?.id);
  const [finished, setFinished] = useState(false);
  // The list can also change by itself, because other phones save receipts too.
  if (items.length === 0 && chosen) {
    setChosen(undefined);
    setFinished(true);
  } else if (items.length > 0 && !chosen) {
    setChosen(items[0].id);
    setFinished(false);
  }
  const item = items.find(({ id }) => id === chosen);
  if (items.length === 0) return finished ? <Done>All done. Every payment here is checked.</Done> : null;

  return (
    <section aria-labelledby="check-heading" className="grid gap-3 md:grid-cols-2 md:gap-8 lg:grid-cols-[2fr_3fr]">
      <div className="grid content-start gap-2">
        <h2 id="check-heading" className="text-lg font-medium tracking-tight">
          Check these <span className="ml-0.5 text-xs font-normal tracking-normal text-muted-foreground">{items.length + more}</span>
        </h2>
        <ul className="-mx-3 grid gap-1">
          {items.map(({ id, provider, paidWith, amount, saved, twice }) => (
            <li key={id}>
              <button
                type="button"
                aria-pressed={id === chosen}
                onClick={() => setChosen(id)}
                className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-muted motion-reduce:transition-none"
              >
                <ReceiptThumb provider={provider} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium tabular-nums wrap-anywhere">
                    {paidWith} {amount}
                  </span>
                  <span className={`block text-xs ${twice ? "text-destructive" : "text-muted-foreground"}`}>
                    {twice ? "Used twice" : "Not ticked yet"}
                  </span>
                </span>
                <span className="max-w-32 text-right text-xs text-muted-foreground tabular-nums wrap-anywhere">{saved}</span>
              </button>
            </li>
          ))}
        </ul>
        {more > 0 && <p className="text-xs text-muted-foreground">And {more} more. They show here when these are done.</p>}
      </div>
      {item ? <Chosen key={item.id} item={item} /> : <Done>That one is done. Choose the next receipt.</Done>}
    </section>
  );
}

/** Instead of the next receipt, or the second tap of a double tap would tick that one too. */
function Done({ children }: { children: string }) {
  const text = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    // The button that was pressed is gone. Never takes the focus from something else, such as the search.
    if (document.activeElement === document.body) text.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="grid min-h-40 place-items-center rounded-xl bg-muted p-5 text-center text-muted-foreground">
      <p ref={text} tabIndex={-1} className="focus-visible:outline-none">
        {children}
      </p>
    </div>
  );
}

function Chosen({ item }: { item: ToCheck }) {
  const { id, provider, paidWith, amount, reference, saved, twice } = item;
  const paper = (note: string) => (
    <ReceiptPaper provider={provider} paidWith={paidWith} amount={amount} reference={reference} note={note} />
  );
  return (
    <div className={`grid content-start gap-5 rounded-xl bg-muted p-5 ${twice ? "lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-center" : ""}`}>
      <div className="relative grid place-items-center overflow-hidden px-4 pt-6 pb-5 lg:overflow-visible">
        {twice && (
          <div aria-hidden className="absolute -translate-x-8 -translate-y-1 -rotate-8">
            {paper(saved)}
          </div>
        )}
        <Link
          href={`/scan/${id}`}
          className={`rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${twice ? "relative translate-x-4 translate-y-1 rotate-3" : ""}`}
        >
          {/* Not a label, because that would hide the reference number from screen readers. */}
          <span className="sr-only">Open this receipt</span>
          {paper(saved)}
        </Link>
      </div>
      {twice ? (
        <div className="grid justify-items-start gap-4">
          <div className="grid gap-1">
            <h3 className="font-medium">This receipt was used twice</h3>
            <p className="text-muted-foreground wrap-anywhere">{twice.first} This one isn&apos;t in your total.</p>
          </div>
          {twice.firstId && (
            <Link href={`/scan/${twice.firstId}`} className={buttonVariants({ variant: "outline" })}>
              See the first one
            </Link>
          )}
        </div>
      ) : (
        <OwnerReceiptActions bare arrived={false} setArrived={setArrived.bind(null, id)} remove={removePayment.bind(null, id)} />
      )}
    </div>
  );
}
