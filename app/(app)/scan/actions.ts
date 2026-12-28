"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/auth/member";
import { readCheck, type CheckState } from "@/lib/check";
import { demoPath, demoReading, isDemoSample } from "@/lib/demo";
import { createAdminClient } from "@/lib/supabase/admin";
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

/** Scans one of the made-up receipts of the demo, and gives its id. The answer is stored, so the AI is not asked. */
export async function scanSample(picture: string): Promise<{ id: string } | { error: string }> {
  const { userId, store } = await requireMember();
  if (!store.demo || !isDemoSample(picture)) return { error: "This receipt is only in the demo." };
  const id = randomUUID();
  const { error } = await createAdminClient().rpc("scan_demo_receipt", {
    payment_id: id,
    member_id: userId,
    photo_path: demoPath(id, picture),
    new_reading: demoReading(picture),
  });
  if (error?.code === "54000") return { error: "This demo store is full. Press Start over on the home page." };
  if (error) {
    console.error("Scanning a demo receipt failed:", error.code);
    return { error: "We couldn't scan the receipt. Try again in a minute." };
  }
  return { id };
}

/** Puts a draft away, and opens the scan page to take the photo again, or the home page. */
export async function discardDraft(id: string, retake: boolean): Promise<{ error?: string }> {
  await requireMember();
  const { data, error } = await (await createClient()).rpc("discard_draft", { payment_id: id });
  if (error?.code === "42501") return { error: "Only the person who took this photo can discard it." };
  if (error) {
    console.error("Discarding a receipt failed:", error.code);
    return { error: "We couldn't discard the receipt. Try again in a minute." };
  }
  refresh();
  // Saved in another window just before. The page then shows that.
  if (data !== "removed") return {};
  redirect(retake ? "/scan" : "/");
}

export type OwnerActionState = { error?: string };

/** Owner ticks or unticks a saved payment as arrived after checking their e-wallet or bank. */
export async function setArrived(id: string, arrived: boolean): Promise<OwnerActionState> {
  const { role } = await requireMember();
  if (role !== "owner") return { error: "Only the store owner can mark payments as arrived." };

  const { error } = await (await createClient()).rpc("set_arrived", { payment_id: id, arrived });
  if (error?.code === "42501") return { error: "Only the store owner can mark payments as arrived." };
  // Removed in another window just before (23514). The page then shows that.
  if (error && error.code !== "23514") {
    console.error("Updating arrival failed:", error.code);
    return { error: "We couldn't update this receipt. Try again in a minute." };
  }
  refresh();
  return {};
}

/** Owner removes a wrong entry, freeing its reference number so the right receipt can be saved. */
export async function removePayment(id: string): Promise<OwnerActionState> {
  const { role } = await requireMember();
  if (role !== "owner") return { error: "Only the store owner can remove a receipt." };

  const { error } = await (await createClient()).rpc("remove_payment", { payment_id: id });
  if (error?.code === "42501") return { error: "Only the store owner can remove a receipt." };
  if (error) {
    console.error("Removing a receipt failed:", error.code);
    return { error: "We couldn't remove this receipt. Try again in a minute." };
  }
  refresh();
  return {};
}
