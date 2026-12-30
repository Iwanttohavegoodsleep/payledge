import Link from "next/link";
import { ReceiptThumb } from "@/components/receipt-paper";
import { card } from "@/components/sheet";
import { needsName, paidWith } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { toPesos } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { when } from "@/lib/when";

/** The receipts that this person photographed, and did not save or discard yet. */
export async function Unfinished({ userId, timezone }: { userId: string; timezone: string }) {
  const { data, error } = await (await createClient())
    .from("payments")
    .select("id, captured_at, ai_result")
    // An owner can read everyone's, but only the person who took the photo can finish it.
    .eq("created_by", userId)
    .eq("status", "draft")
    .order("captured_at", { ascending: false });
  if (error) throw new Error(`Could not read the unfinished receipts: ${error.code}`);
  if (data.length === 0) return null;
  return (
    <section aria-labelledby="unfinished" className={`grid gap-3 ${card}`}>
      <h2 id="unfinished" className="text-lg font-medium tracking-tight">
        Not saved yet
      </h2>
      <ul className="grid gap-2">
        {data.map(({ id, captured_at, ai_result }) => {
          const reading = receiptExtractionSchema.safeParse(ai_result).data;
          return (
            <li key={id}>
              <Link
                href={`/scan/${id}`}
                className="flex min-h-14 items-center gap-3 rounded-xl bg-muted px-4 py-3 transition-colors duration-[140ms] hover:bg-border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
              >
                <ReceiptThumb provider={reading?.provider ?? null} />
                <span className="min-w-0 flex-1">
                  <span className="block wrap-anywhere">
                    {reading?.provider ? paidWith(reading.provider, needsName(reading.provider) ? reading.provider_name : null) : "Receipt"}
                  </span>
                  <span className="block text-xs text-muted-foreground">Taken {when(new Date(captured_at), timezone)}</span>
                </span>
                <span className="shrink-0 tabular-nums">
                  {reading?.amount_centavos ? toPesos(reading.amount_centavos) : <span className="text-destructive">Not read</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
