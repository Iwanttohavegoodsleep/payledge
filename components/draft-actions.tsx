"use client";

import { useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";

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
  discard: (state: { error?: string }, retake: boolean) => Promise<{ error?: string }>;
};

/** What to do with a receipt besides saving it. */
export function DraftActions({ id, again, discard }: Props) {
  const router = useRouter();
  const [reading, setReading] = useState(false);
  const [opening, startOpening] = useTransition();
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const here = useRef(true);
  // Leaving the page while the photo is read must not bring the person back.
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const [state, leave, leaving] = useActionState(async (previous: { error?: string }, retake: boolean) => {
    try {
      return await discard(previous, retake);
    } catch (error) {
      // The browser throws a TypeError when it can't reach the server. Anything else, such as a redirect, is for Next.js.
      if (!(error instanceof TypeError)) throw error;
      return { error: offline };
    }
  }, {});
  const busy = reading || opening || leaving;
  const putAway = (retake: boolean) => {
    setError("");
    startTransition(() => leave(retake));
  };

  async function readAgain() {
    setReading(true);
    setError("");
    const response = await fetch(`/api/receipts/${id}/extract`, { method: "POST" }).catch(() => null);
    const answer = response?.ok ? await response.json().catch(() => null) : null;
    setReading(false);
    if (!here.current) return;
    if (!answer) {
      return setError(!response ? offline : (problems[response.status] ?? "We couldn't read the photo. Try again in a minute."));
    }
    // "not_a_draft" means that it was saved or put away in another window. The page then shows that.
    const failed = answer.problem && answer.problem !== "not_a_draft";
    if (failed) setError("That didn't work. Type what the photo shows, or try again later.");
    startOpening(() => {
      router.replace(failed ? `/scan/${id}?problem=${answer.problem}` : `/scan/${id}`, { scroll: false });
      router.refresh();
    });
  }

  const message = error || state.error;
  return (
    <div className="grid gap-2">
      {/* Always here, because screen readers only read out changes in a place they already know. */}
      <p role="status" className="sr-only">
        {reading || opening ? "Reading the receipt" : ""}
      </p>
      {message && !busy && (
        <p role="alert" className="text-destructive">
          {message}
        </p>
      )}
      {asking ? (
        <div role="group" aria-label="Discard this receipt?" className="grid gap-2">
          <p>Discard this receipt? You can&apos;t save it after that.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button size="lg" variant="destructive" disabled={busy} onClick={() => putAway(false)}>
              {leaving ? "Discarding" : "Discard"}
            </Button>
            {/* Where the first "Discard" was, so a double tap discards nothing. */}
            <Button size="lg" variant="secondary" autoFocus disabled={busy} onClick={() => setAsking(false)}>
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
              Take it again
            </Button>
            <Button size="lg" variant="destructive" disabled={busy} onClick={() => setAsking(true)}>
              Discard
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
