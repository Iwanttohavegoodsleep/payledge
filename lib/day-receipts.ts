import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { SummaryPayment } from "@/lib/receipt-summary";

export const summaryColumns =
  "id, status, amount_centavos, provider, provider_name, reference_number, captured_at, arrived_at, created_by, duplicate_of, ai_result";

/**
 * All saved and reused receipts from `start` up to `end`, newest first, that this person may see. Supabase gives at most
 * 1,000 rows at a time and says nothing about the rest, so without the count the total of a busy day would be too low.
 */
export async function readDay(supabase: SupabaseClient<Database>, start: string, end: string) {
  const rows: SummaryPayment[] = [];
  for (;;) {
    const { data, error, count } = await supabase
      .from("payments")
      .select(summaryColumns, { count: "exact" })
      .gte("captured_at", start)
      .lt("captured_at", end)
      .in("status", ["saved", "duplicate"])
      .order("captured_at", { ascending: false })
      .order("id")
      .range(rows.length, rows.length + 999);
    if (error) throw new Error(`Could not load receipts: ${error.code}`);
    rows.push(...data);
    if (data.length === 0 || rows.length >= (count ?? 0)) return rows;
  }
}
