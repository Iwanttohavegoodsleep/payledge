"use client";

import { Check } from "lucide-react";
import { useActionState } from "react";
import type { OwnerActionState } from "@/app/(app)/scan/actions";
import { Button } from "@/components/ui/button";

type Props = {
  arrived: boolean;
  onToggleArrived: () => Promise<OwnerActionState>;
  onRemove: () => Promise<OwnerActionState>;
};

/** Owner-only controls on a saved receipt: tick/untick arrived and remove the entry. */
export function OwnerReceiptActions({ arrived, onToggleArrived, onRemove }: Props) {
  const [arriveState, runArrive, arriving] = useActionState(async (): Promise<OwnerActionState> => {
    try {
      return await onToggleArrived();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    }
  }, {});

  const [removeState, runRemove, removing] = useActionState(async (): Promise<OwnerActionState> => {
    try {
      return await onRemove();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      return { error: "Check your connection, then try again." };
    }
  }, {});

  const busy = arriving || removing;
  const error = arriveState.error || removeState.error;

  return (
    <div className="grid gap-3 rounded-xl bg-muted p-4">
      <div className="grid gap-1">
        <h2 className="text-base font-medium">
          {arrived ? "Marked as arrived" : "Did this payment arrive?"}
        </h2>
        <p className="text-muted-foreground">
          {arrived
            ? "You ticked this payment after checking your account. Untick if you ticked it by mistake."
            : "Look for this reference number in your e-wallet or bank, then tick it here."}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <form action={runArrive}>
          <Button type="submit" variant={arrived ? "outline" : "default"} size="lg" disabled={busy}>
            {!arrived && <Check aria-hidden />}
            {arriving ? "Updating" : arrived ? "Untick arrived" : "It arrived"}
          </Button>
        </form>
        <form action={runRemove}>
          <Button type="submit" variant="outline" size="lg" disabled={busy}>
            {removing ? "Removing" : "Remove"}
          </Button>
        </form>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
