"use client";

import { Check } from "lucide-react";
import { useId, useLayoutEffect, useState, useTransition } from "react";
import type { OwnerActionState } from "@/app/(app)/scan/actions";
import { Button } from "@/components/ui/button";

type Props = {
  arrived: boolean;
  setArrived: (arrived: boolean) => Promise<OwnerActionState>;
  remove: () => Promise<OwnerActionState>;
  /** Without its own grey panel, for a place that is one already. */
  bare?: boolean;
};

/** What only the owner can do with a saved receipt. Starts again when the page is left, because staff share phones. */
export function OwnerReceiptActions(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Actions key={visit} {...props} />;
}

function Actions({ arrived, setArrived, remove, bare }: Props) {
  const [busy, start] = useTransition();
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<"" | "open" | "closed">("");
  const questionId = useId();
  // In a panel of another section, its heading is one level lower.
  const Heading = bare ? "h3" : "h2";

  function run(action: () => Promise<OwnerActionState>) {
    setError("");
    start(async () => {
      try {
        setError((await action()).error ?? "");
      } catch (error) {
        // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
        if (!(error instanceof TypeError)) throw error;
        setError("Check your connection, then try again.");
      }
    });
  }

  function ask(next: "open" | "closed") {
    setError("");
    setQuestion(next);
  }

  return (
    <div className={`grid gap-3 ${bare ? "" : "rounded-xl bg-muted p-4"}`}>
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {busy ? "One moment" : ""}
      </p>
      {question === "open" ? (
        <div role="group" aria-labelledby={questionId} className="grid gap-3">
          <p id={questionId}>Remove this receipt? It leaves the total, and you can&apos;t bring it back.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="outline" className="text-destructive" disabled={busy} onClick={() => run(remove)}>
              {busy ? "Removing" : "Remove"}
            </Button>
            {/* On the side where the first "Remove" was, so a double tap removes nothing. */}
            <Button
              size="lg"
              variant="outline"
              autoFocus
              aria-describedby={questionId}
              disabled={busy}
              onClick={() => ask("closed")}
            >
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-1">
            <Heading className="font-medium">{arrived ? "This payment arrived" : "Did this payment arrive?"}</Heading>
            <p className="text-muted-foreground">
              {arrived
                ? "You ticked it after looking in your own account. Untick it if that was a mistake."
                : "Look for this reference number in your e-wallet or bank, then tick it here."}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" className="px-2" variant={arrived ? "outline" : "default"} disabled={busy} onClick={() => run(() => setArrived(!arrived))}>
              {!arrived && !busy && <Check aria-hidden />}
              {busy ? "One moment" : arrived ? "Untick" : "It arrived"}
            </Button>
            <Button
              size="lg"
              variant="outline"
              // After "Keep it", which is gone.
              autoFocus={question === "closed"}
              disabled={busy}
              onClick={() => ask("open")}
            >
              Remove
            </Button>
          </div>
        </>
      )}
      {error && !busy && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
