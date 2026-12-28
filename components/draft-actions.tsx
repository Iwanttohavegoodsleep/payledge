"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import type { DiscardState } from "@/app/(app)/scan/actions";
import { Button } from "@/components/ui/button";

type DraftActionsProps = {
  id: string;
  canRetry: boolean;
  discardAction: () => Promise<DiscardState>;
};

const retryProblems: Record<number, string> = {
  401: "You are signed out. Sign in, then try again.",
  403: "You are not in a store any more. Ask the owner.",
  404: "This draft could not be found.",
};

/** Retry reading a failed draft photo, or discard the draft while keeping its row. */
export function DraftActions({ id, canRetry, discardAction }: DraftActionsProps) {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [refreshing, startRefreshing] = useTransition();
  const [retryError, setRetryError] = useState("");

  const [discardState, runDiscard, discarding] = useActionState(async (): Promise<DiscardState> => {
    try {
      return await discardAction();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    }
  }, {});

  const busy = retrying || refreshing || discarding;

  async function retry() {
    if (busy) return;
    setRetrying(true);
    setRetryError("");
    const response = await fetch(`/api/receipts/${id}/extract`, { method: "POST" }).catch(() => null);
    setRetrying(false);
    if (!response) {
      setRetryError("Check your connection, then try again.");
      return;
    }
    if (!response.ok) {
      setRetryError(retryProblems[response.status] ?? "We couldn't read the photo right now. Try again in a minute.");
      return;
    }
    startRefreshing(() => router.refresh());
  }

  return (
    <div className="grid gap-2">
      {canRetry && (
        <Button type="button" variant="secondary" size="lg" disabled={busy} onClick={retry}>
          {retrying || refreshing ? "Reading again" : "Try reading again"}
        </Button>
      )}
      <form action={runDiscard} className="grid">
        <Button type="submit" variant="ghost" size="lg" disabled={busy}>
          {discarding ? "Discarding" : "Discard draft"}
        </Button>
      </form>
      {(retryError || discardState.error) && (
        <p role="alert" className="text-destructive">
          {retryError || discardState.error}
        </p>
      )}
    </div>
  );
}

/** Compact discard button for a draft row inside a grey panel. */
export function DiscardDraftButton({ action }: { action: () => Promise<DiscardState> }) {
  const [state, runDiscard, pending] = useActionState(async (): Promise<DiscardState> => {
    try {
      return await action();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    }
  }, {});

  return (
    <div className="grid justify-items-end gap-1">
      <form action={runDiscard}>
        <Button type="submit" variant="outline" disabled={pending}>
          {pending ? "Discarding" : "Discard"}
        </Button>
      </form>
      {state.error && (
        <p role="alert" className="text-xs text-destructive">
          {state.error}
        </p>
      )}
    </div>
  );
}
