"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth/member";
import { isValidDay } from "@/lib/calendar";
import { createClient } from "@/lib/supabase/server";

/** Loads the data of the open page again. */
export async function reloadPage() {
  await requireMember();
  refresh();
}

/** How many receipts this person can see on each day of a YYYY-MM month. Days without any are left out. */
export async function receiptDays(month: string): Promise<Record<string, number>> {
  await requireMember();
  const first = `${month}-01`;
  if (!isValidDay(first)) return {};
  const { data, error } = await (await createClient()).rpc("days_with_receipts", { month: first });
  if (error) throw new Error(`Could not count receipts: ${error.code}`);
  return Object.fromEntries(data.map(({ day, receipts }) => [day, receipts]));
}
