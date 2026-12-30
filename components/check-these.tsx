"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { removePayment, setArrived } from "@/app/(app)/scan/actions";
import { OwnerReceiptActions } from "@/components/owner-receipt-actions";
import { ReceiptPaper, ReceiptThumb } from "@/components/receipt-paper";
import { card } from "@/components/sheet";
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

type Props = { items: ToCheck[]; more: number };

/** What the owner still has to look at. The chosen one opens in its own place, with its receipt and its decision. */
export function CheckThese(props: Props) {
  // Next.js keeps a page that was left. Start again, or an old message would be there when someone comes back.
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <List key={visit} {...props} />;
}

function List({ items, more }: Props) {
  const [chosen, setChosen] = useState<string | undefined>(items[0]?.id);
  /** Where the chosen one was, to say there that it is done. */
  const [place, setPlace] = useState(0);
  const [pressed, setPressed] = useState(false);
  const [finished, setFinished] = useState(false);
  const now = items.findIndex(({ id }) => id === chosen);
  // The list can also change by itself, because other phones save receipts too.
  if (items.length === 0 && chosen) {
    setChosen(undefined);
    setFinished(true);
  } else if (items.length > 0 && !chosen) {
    setChosen(items[0].id);
    setPressed(false);
    setFinished(false);
  } else if (now >= 0 && now !== place) {
    setPlace(now);
  }
  // If it comes back by itself later, nobody pressed it.
  if (now < 0 && pressed) setPressed(false);
  if (items.length === 0) {
    if (!finished) return null;
    return (
      <div className={card}>
        <Done>All done. Every payment here is checked.</Done>
      </div>
    );
  }

  const rows = items.map((item) => (
    <li key={item.id}>
      {item.id === chosen ? (
        <Chosen item={item} focus={pressed} />
      ) : (
        <Row
          item={item}
          choose={() => {
            setChosen(item.id);
            setPressed(true);
          }}
        />
      )}
    </li>
  ));
  if (now < 0) {
    rows.splice(
      place,
      0,
      <li key="done">
        <Done>That one is done. Choose the next receipt.</Done>
      </li>,
    );
  }
  return (
    <section aria-labelledby="check-heading" className={`grid gap-3 ${card}`}>
      <h2 id="check-heading" className="text-lg font-medium tracking-tight">
        Check these <span className="ml-0.5 text-xs font-normal tracking-normal text-muted-foreground">{items.length + more}</span>
      </h2>
      <ul className="@container grid gap-1">{rows}</ul>
      {more > 0 && <p className="text-xs text-muted-foreground">And {more} more. They show here when these are done.</p>}
    </section>
  );
}

function Row({ item: { provider, paidWith, amount, saved, twice }, choose }: { item: ToCheck; choose: () => void }) {
  return (
    <button
      type="button"
      onClick={choose}
      className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none"
    >
      <ReceiptThumb provider={provider} />
      <span className="min-w-0 flex-1">
        <span className="block font-medium wrap-anywhere">{paidWith}</span>
        <span className="block text-xs text-muted-foreground tabular-nums wrap-anywhere">
          <span className={twice ? "text-destructive" : ""}>{twice ? "Used twice" : "Not ticked yet"}</span>, {saved}
        </span>
      </span>
      <span className="whitespace-nowrap tabular-nums">{amount}</span>
      <ChevronDown aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </button>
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

function Chosen({ item, focus }: { item: ToCheck; focus: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  // On a phone its buttons come to where the row was pressed, so the second tap of a double tap must do nothing.
  const [settled, setSettled] = useState(!focus);
  useEffect(() => {
    if (!focus) return;
    // It takes the place of the row that was pressed, which can move it out of sight.
    panel.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "nearest" });
    const timer = window.setTimeout(() => setSettled(true), 500);
    return () => window.clearTimeout(timer);
  }, [focus]);
  const { id, provider, paidWith, amount, reference, saved, twice } = item;
  const paper = (note: string) => (
    <ReceiptPaper provider={provider} paidWith={paidWith} amount={amount} reference={reference} note={note} />
  );
  return (
    <div
      ref={panel}
      role="group"
      aria-label={`${paidWith} ${amount}`}
      tabIndex={-1}
      className="my-1 grid scroll-my-4 gap-5 rounded-xl bg-muted p-5 focus-visible:outline-none @xl:grid-cols-[16.5rem_minmax(0,1fr)] @xl:items-center xl:gap-8"
    >
      <div className="relative grid place-items-center overflow-hidden px-4 pt-6 pb-5 @xl:overflow-visible @xl:px-0">
        {twice && (
          <div aria-hidden className="absolute -translate-x-8 -translate-y-1 @xl:-translate-x-5 -rotate-8">
            {paper(saved)}
          </div>
        )}
        <Link
          href={`/scan/${id}`}
          className={`rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${twice ? "relative translate-x-4 translate-y-1 @xl:translate-x-5 rotate-3" : ""}`}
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
        <div className={settled ? "" : "pointer-events-none"}>
          <OwnerReceiptActions bare arrived={false} setArrived={setArrived.bind(null, id)} remove={removePayment.bind(null, id)} />
        </div>
      )}
    </div>
  );
}
