"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth/member";
import { readCheck, type CheckState } from "@/lib/check";
import { createClient } from "@/lib/supabase/server";

/** Saves a receipt after a person checked it. The page then shows what became of it. */
export async function confirmPayment(id: string, _: CheckState, form: FormData): Promise<CheckState> {
  await requireMember();
  const checked = readCheck(form);
  if ("error" in checked) return checked;

  const { error } = await (await createClient()).rpc("confirm_payment", {
    payment_id: id,
    new_provider: checked.provider,
    new_provider_name: checked.name ?? "",
    new_amount: checked.amount,
    new_reference: checked.reference,
  });
  if (error?.code === "42501") return { error: "Only the person who took this photo can save it." };
  if (error) {
    console.error("Saving a receipt failed:", error.code);
    return { error: "We couldn't save the receipt. Try again in a minute." };
  }
  refresh();
  return {};
}

export type DiscardState = { error?: string };

/** Discards a draft by marking it removed while keeping the row and photo. */
export async function discardDraft(id: string): Promise<DiscardState> {
  await requireMember();
  const { error } = await (await createClient()).rpc("discard_draft", { payment_id: id });
  if (error?.code === "42501") return { error: "Only the person who took this photo can discard it." };
  if (error) {
    console.error("Discarding a draft failed:", error.code);
    return { error: "We couldn't discard this draft. Try again in a minute." };
  }
  refresh();
  return {};
}
