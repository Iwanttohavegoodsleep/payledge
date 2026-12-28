import { Camera } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { discardDraft } from "@/app/(app)/scan/actions";
import { DiscardDraftButton } from "@/components/draft-actions";
import { OwnerNav } from "@/components/owner-nav";
import { requireMember } from "@/lib/auth/member";
import { draftNotice } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { createClient } from "@/lib/supabase/server";

function formatDraftTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-PH", {
    timeZone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

async function Home() {
  const { userId, name, role, store } = await requireMember();
  const owner = role === "owner";
  const supabase = await createClient();
  const [{ data: drafts, error: draftsError }, { data: storeRow }] = await Promise.all([
    supabase
      .from("payments")
      .select("id, captured_at, ai_problem, ai_result")
      .eq("created_by", userId)
      .eq("status", "draft")
      .order("captured_at", { ascending: false }),
    supabase.from("stores").select("timezone").eq("id", store.id).maybeSingle(),
  ]);
  if (draftsError) throw new Error(`Could not load unfinished drafts: ${draftsError.code}`);
  const timeZone = storeRow?.timezone ?? "Asia/Manila";

  return (
    <>
      {owner && <OwnerNav current="/" />}
      <div className="grid gap-1.5">
        {!owner && <p className="text-muted-foreground wrap-anywhere">{name}</p>}
        <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
        <p className="text-muted-foreground">Scan a receipt to read and save it.</p>
      </div>
      {drafts && drafts.length > 0 && (
        <section aria-labelledby="unfinished-drafts" className="mt-6 grid gap-2.5">
          <h2 id="unfinished-drafts" className="text-sm font-medium">
            Unfinished drafts
          </h2>
          <ul className="divide-y divide-border rounded-xl bg-muted px-4">
            {drafts.map((draft) => {
              const reading = receiptExtractionSchema.safeParse(draft.ai_result).data;
              const notice = draftNotice(reading, draft.ai_problem);
              return (
                <li key={draft.id} className="flex items-center justify-between gap-3 py-2">
                  <Link
                    href={`/scan/${draft.id}`}
                    className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  >
                    <span className="truncate font-medium">{notice.heading}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatDraftTime(draft.captured_at, timeZone)}
                    </span>
                  </Link>
                  <DiscardDraftButton action={discardDraft.bind(null, draft.id)} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <Link
        href="/scan"
        aria-label="Scan a receipt"
        className="sticky bottom-6 mt-auto grid size-16 place-items-center self-center rounded-full bg-primary text-primary-foreground transition-colors duration-[140ms] hover:bg-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        <Camera aria-hidden className="size-7" />
      </Link>
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Home />
    </Suspense>
  );
}
