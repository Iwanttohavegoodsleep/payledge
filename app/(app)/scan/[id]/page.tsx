import { Check } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { confirmPayment, discardDraft, removePayment, setArrived } from "@/app/(app)/scan/actions";
import { CheckForm } from "@/components/check-form";
import { DraftActions } from "@/components/draft-actions";
import { OwnerReceiptActions } from "@/components/owner-receipt-actions";
import { ReceiptPaper } from "@/components/receipt-paper";
import { ResultHeading } from "@/components/result-heading";
import { buttonVariants } from "@/components/ui/button";
import { ZoomPhoto } from "@/components/zoom-photo";
import { appReadsPerDay } from "@/lib/ai-limit";
import { requireMember } from "@/lib/auth/member";
import { needsName, paidWith } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { toPesos } from "@/lib/money";
import { photoDeleted, readingMessage } from "@/lib/reading";
import { formatDateTimeInZone, receiptLabels } from "@/lib/receipt-summary";
import { photoLink } from "@/lib/receipts";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { when } from "@/lib/when";

export const metadata: Metadata = { title: "Check a receipt | Payledge" };

async function readPayment(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data, error } = await supabase.from("payments").select().eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not read the payment: ${error.code}`);
  // The access rules hide what this person may not see.
  if (!data) notFound();
  let first = false;
  if (data.duplicate_of) {
    const found = await supabase.from("payments").select("id").eq("id", data.duplicate_of).maybeSingle();
    first = !!found.data;
  }
  // A cashier can only read their own name, and only their own payments.
  const creator = await supabase.from("store_members").select("display_name").eq("user_id", data.created_by).maybeSingle();
  return {
    ...data,
    first,
    creatorName: creator.data?.display_name,
    photo: data.image_path && (await photoLink(supabase, data.image_path)),
  };
}

/** When and by whom the receipt was used first, such as "at 2:14 PM by Ana". */
async function readFirstUse(id: string, timezone: string) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("first_use", { payment_id: id }).maybeSingle();
  // The page works without it, and saving still finds a duplicate.
  if (error) console.error("Could not look for the first use:", error.code);
  return data ? `${when(new Date(data.used_at), timezone)} by ${data.used_by}` : undefined;
}

/** The problem in the address, but the daily limit as it is now: the address may be from yesterday, or not say it. */
async function whyNotRead(problem: unknown, storeId: string) {
  const { data, error } = await createAdminClient().rpc("ai_limit_reached", { for_store: storeId, app_limit: appReadsPerDay() });
  if (error) throw new Error(`Could not read the daily limit: ${error.code}`);
  if (data) return "daily_limit";
  return problem === "daily_limit" ? undefined : problem;
}

async function Receipt({ params, searchParams }: PageProps<"/scan/[id]">) {
  const { userId, role, store } = await requireMember();
  const payment = await readPayment((await params).id);
  const { id, status, provider, amount_centavos: amount, reference_number: reference } = payment;

  const reading = receiptExtractionSchema.safeParse(payment.ai_result).data;
  if (status === "draft") {
    // The AI also gives a name for GCash and Maya. Only a bank or another app needs one.
    const name = (reading?.provider && needsName(reading.provider) && reading.provider_name) || "";
    const mine = payment.created_by === userId;
    const { heading, text, again, ready } = mine
      ? payment.photo
        ? readingMessage(reading, reading ? undefined : await whyNotRead((await searchParams).problem, store.id))
        : photoDeleted
      : { heading: "Not checked yet", text: "The person who took this photo still has to check and save it." };
    const actions = <DraftActions id={id} again={again} discard={discardDraft.bind(null, id)} />;
    const used = mine ? await readFirstUse(id, store.timezone) : undefined;
    return (
      <Screen photo={payment.photo} deletedNote={!mine}>
        <div className="grid gap-1.5">
          <h1 className="text-lg font-medium tracking-tight">{heading}</h1>
          <p className="text-muted-foreground">{text}</p>
        </div>
        {mine ? (
          <>
            {!ready && actions}
            <CheckForm
              action={confirmPayment.bind(null, id)}
              start={{
                amount: reading?.amount_centavos ? (reading.amount_centavos / 100).toFixed(2) : "",
                reference: reading?.reference_number ?? "",
                provider: reading?.provider ?? "",
                name,
              }}
              used={used}
            />
            {ready && actions}
          </>
        ) : (
          <Link href="/" className={buttonVariants({ variant: "secondary", size: "lg" })}>
            Back to my store
          </Link>
        )}
      </Screen>
    );
  }

  const used = status === "duplicate" ? await readFirstUse(id, store.timezone) : undefined;
  const paper = provider && amount && reference && (
    <ReceiptPaper provider={provider} paidWith={paidWith(provider, payment.provider_name)} amount={toPesos(amount)} reference={reference} />
  );
  const labels = receiptLabels(payment);
  const capturedLabel = formatDateTimeInZone(payment.captured_at, store.timezone);
  const owns = status === "saved" && role === "owner";
  return (
    <Screen photo={payment.photo} photoLast deletedNote>
      {paper && (
        <div className="relative grid place-items-center overflow-hidden rounded-xl bg-muted px-4 py-8">
          {status === "duplicate" && (
            <div aria-hidden className="absolute -translate-x-5 -translate-y-3 -rotate-6 opacity-55">
              {paper}
            </div>
          )}
          <div className={status === "duplicate" ? "relative translate-x-3 rotate-3" : undefined}>{paper}</div>
        </div>
      )}
      <div className="grid gap-1.5">
        {status === "saved" ? (
          <>
            {/* The keys make the heading take the focus again when the receipt is removed. */}
            <ResultHeading key="saved">Receipt saved</ResultHeading>
            <p className="text-xs text-muted-foreground tabular-nums wrap-anywhere">
              Scanned {payment.creatorName && `by ${payment.creatorName}, `}{capturedLabel}
            </p>
            <div className="flex flex-wrap items-center gap-2 empty:hidden">
              {payment.arrived_at && (
                <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs text-success">
                  <Check aria-hidden className="size-3.5" />
                  Arrived
                </span>
              )}
              {labels.edited && (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Edited</span>
              )}
              {labels.typedByHand && (
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Typed by hand</span>
              )}
            </div>
          </>
        ) : status === "duplicate" ? (
          <>
            <ResultHeading problem>Already used</ResultHeading>
            <p className="text-xs text-muted-foreground tabular-nums wrap-anywhere">
              Scanned {payment.creatorName && `by ${payment.creatorName}, `}{capturedLabel}
            </p>
            {(labels.edited || labels.typedByHand) && (
              <div className="flex flex-wrap items-center gap-2">
                {labels.edited && (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Edited</span>
                )}
                {labels.typedByHand && (
                  <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs text-muted-foreground">Typed by hand</span>
                )}
              </div>
            )}
            <p className="text-muted-foreground wrap-anywhere">
              {used ? `Already saved ${used}` : "A receipt with this reference number was saved before"}, so this one is not
              counted. Ask the customer for the new payment before handing over the items.
            </p>
            {payment.first && (
              <Link href={`/scan/${payment.duplicate_of}`} className="flex min-h-11 items-center justify-self-start underline underline-offset-4">
                See the first one
              </Link>
            )}
          </>
        ) : (
          <>
            <ResultHeading key="removed">This receipt was removed</ResultHeading>
            <p className="text-muted-foreground">
              It is not in the total, and its reference number can be used again.
            </p>
          </>
        )}
      </div>
      {owns && (
        <OwnerReceiptActions
          arrived={Boolean(payment.arrived_at)}
          setArrived={setArrived.bind(null, id)}
          remove={removePayment.bind(null, id)}
        />
      )}
      <div className="grid gap-2">
        <Link href="/scan" className={buttonVariants({ size: "lg", variant: owns ? "secondary" : "default" })}>
          Scan another
        </Link>
        <Link href="/" className={buttonVariants({ variant: "secondary", size: "lg" })}>
          Back to my store
        </Link>
      </div>
    </Screen>
  );
}

/** The photo beside the rest. On phones it is above, or below once there is a result, so the result shows without scrolling. */
function Screen({ photo, photoLast, deletedNote, children }: {
  photo: string | null;
  photoLast?: boolean;
  /** Whether to say so when the photo is gone. */
  deletedNote?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={photo ? "grid items-start gap-6 md:grid-cols-2 md:gap-10" : "mx-auto grid w-full max-w-md grid-cols-1"}>
      {photo && (
        <div className={`min-w-0 md:sticky md:top-6 ${photoLast ? "max-md:order-last" : ""}`}>
          <ZoomPhoto key={String(photoLast)} src={photo} />
        </div>
      )}
      <div className="grid min-w-0 gap-5">
        {children}
        {!photo && deletedNote && <p className="text-xs text-muted-foreground">The photo was deleted. Photos are kept for 7 days.</p>}
      </div>
    </div>
  );
}

export default function ReceiptPage(props: PageProps<"/scan/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Receipt {...props} />
    </Suspense>
  );
}
