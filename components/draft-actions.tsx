"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useLayoutEffect, useRef, useState, useTransition } from "react";
import { Button, buttonVariants } from "@/components/ui/button";

const offline = "Check your connection, then try again.";
const problems: Record<number, string> = {
  401: "You are signed out. Sign in, and open the receipt again from your store.",
  403: "You are not in a store any more. Ask the owner.",
};

type Props = {
  id: string;
  /** Whether the AI may try the same photo again. */
  again?: boolean;
  /** Puts the receipt away. Then opens the scan page to take the photo again, or the home page. */
  discard: (retake: boolean) => Promise<{ error?: string }>;
};

/** What to do with a receipt besides saving it. Starts again when the page is left, because staff share phones. */
export function DraftActions(props: Props) {
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Actions key={visit} {...props} />;
}

function Actions({ id, again, discard }: Props) {
  const router = useRouter();
  const [reading, setReading] = useState(false);
  const [opening, startOpening] = useTransition();
  const [leaving, startLeaving] = useTransition();
  const [error, setError] = useState("");
  const [question, setQuestion] = useState<"" | "open" | "closed">("");
  const questionId = useId();
  const visits = useRef(0);
  // Leaving the page while the photo is read must not bring the person back.
  useEffect(() => () => void visits.current++, []);
  const busy = reading || opening || leaving;

  function putAway(retake: boolean) {
    setError("");
    startLeaving(async () => {
      try {
        setError((await discard(retake)).error ?? "");
      } catch (error) {
        // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
        if (!(error instanceof TypeError)) throw error;
        setError(offline);
      }
    });
  }

  async function readAgain() {
    const visit = visits.current;
    setReading(true);
    setError("");
    const response = await fetch(`/api/receipts/${id}/extract`, { method: "POST" }).catch(() => null);
    const answer = response?.ok ? await response.json().catch(() => null) : null;
    if (visit !== visits.current) return;
    setReading(false);
    if (!answer) {
      return setError(!response ? offline : (problems[response.status] ?? "We couldn't read the photo. Try again in a minute."));
    }
    // "not_a_draft" means that it was saved or put away in another window. The page then shows that.
    const failed = answer.problem && answer.problem !== "not_a_draft";
    // At the daily limit the page says so, and trying later today won't help.
    if (failed && answer.problem !== "daily_limit") setError("That didn't work. Type what the photo shows, or try again later.");
    startOpening(() => {
      router.replace(failed ? `/scan/${id}?problem=${answer.problem}` : `/scan/${id}`, { scroll: false });
      router.refresh();
    });
  }

  return (
    <div className="grid gap-2">
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {reading || opening ? "Reading the receipt" : leaving ? "Putting the receipt away" : ""}
      </p>
      {error && !busy && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {question === "open" ? (
        <div role="group" aria-labelledby={questionId} className="grid gap-2">
          <p id={questionId}>Discard this receipt? You can&apos;t save it after that.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="destructive" disabled={busy} onClick={() => putAway(false)}>
              {leaving ? "Discarding" : "Discard"}
            </Button>
            {/* Where the first "Discard" was, so a double tap discards nothing. */}
            <Button
              size="lg"
              variant="secondary"
              autoFocus
              aria-describedby={questionId}
              disabled={busy}
              onClick={() => {
                setError("");
                setQuestion("closed");
              }}
            >
              Keep it
            </Button>
          </div>
        </div>
      ) : (
        <>
          {again && (
            <Button size="lg" variant="secondary" disabled={busy} onClick={readAgain}>
              {reading || opening ? "Reading the receipt" : "Read it again"}
            </Button>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="secondary" disabled={busy} onClick={() => putAway(true)}>
              {leaving ? "One moment" : "Take it again"}
            </Button>
            <Button
              size="lg"
              variant="destructive"
              // After "Keep it", which is gone.
              autoFocus={question === "closed"}
              disabled={busy}
              onClick={() => {
                setError("");
                setQuestion("open");
              }}
            >
              Discard
            </Button>
          </div>
          <Link href="/" className={buttonVariants({ variant: "ghost", size: "lg" })}>
            Finish it later
          </Link>
        </>
      )}
    </div>
  );
}
