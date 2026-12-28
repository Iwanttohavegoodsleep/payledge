import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { z } from "zod";
import { confirmPayment } from "@/app/(app)/scan/actions";
import { CheckForm } from "@/components/check-form";
import { ReceiptPaper } from "@/components/receipt-paper";
import { ResultHeading } from "@/components/result-heading";
import { buttonVariants } from "@/components/ui/button";
import { ZoomPhoto } from "@/components/zoom-photo";
import { requireMember } from "@/lib/auth/member";
import { needsName, paidWith, type Provider } from "@/lib/check";
import { receiptExtractionSchema } from "@/lib/extract";
import { toPesos } from "@/lib/money";
import { photoLink } from "@/lib/receipts";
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
  return { ...data, first, photo: data.image_path && (await photoLink(supabase, data.image_path)) };
}

/** When and by whom this reference was saved first, such as "at 2:14 PM by Ana". */
async function readFirstUse(provider: Provider, reference: string, timezone: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("first_use", { used_provider: provider, used_reference: reference })
    .maybeSingle();
  if (error) throw new Error(`Could not look for the first use: ${error.code}`);
  return data ? `${when(new Date(data.used_at), timezone)} by ${data.used_by}` : undefined;
}

async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  const { userId, store } = await requireMember();
  const payment = await readPayment((await params).id);
  const { id, status, provider, amount_centavos: amount, reference_number: reference } = payment;

  if (status === "draft") {
    const reading = receiptExtractionSchema.safeParse(payment.ai_result).data;
    // The AI also gives a name for GCash and Maya. Only a bank or another app needs one.
    const name = (reading?.provider && needsName(reading.provider) && reading.provider_name) || "";
    const complete =
      reading?.amount_centavos && reading.reference_number && reading.provider && (name || !needsName(reading.provider));
    const mine = payment.created_by === userId;
    const used =
      mine && reading?.provider && reading.reference_number
        ? await readFirstUse(reading.provider, reading.reference_number, store.timezone)
        : undefined;
    return (
      <Screen photo={payment.photo}>
        <div className="grid gap-1.5">
          <h1 className="text-lg font-medium tracking-tight">
            {!mine
              ? "Not checked yet"
              : complete
                ? "Same as the photo?"
                : reading && !reading.is_receipt
                  ? "Is this a receipt?"
                  : "Type what the photo shows"}
          </h1>
          <p className="text-muted-foreground">
            {!mine
              ? "The person who took this photo still has to check and save it."
              : complete
                ? "Compare each value with the photo, and fix what is wrong."
                : reading && !reading.is_receipt
                  ? "We couldn't find a payment in this photo. If there is one, type what it shows."
                  : "We couldn't read all of it. Fill in what is missing, or scan the receipt again."}
          </p>
        </div>
        {mine && (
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
        )}
        <Link
          href={mine ? "/scan" : "/"}
          className={buttonVariants({ variant: "secondary", size: "lg" })}
        >
          {mine ? "Scan again" : "Back to my store"}
        </Link>
      </Screen>
    );
  }

  const used =
    status === "duplicate" && provider && reference ? await readFirstUse(provider, reference, store.timezone) : undefined;
  const paper = provider && amount && reference && (
    <ReceiptPaper paidWith={paidWith(provider, payment.provider_name)} amount={toPesos(amount)} reference={reference} />
  );
  return (
    <Screen photo={payment.photo} photoLast>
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
          <ResultHeading>Receipt saved</ResultHeading>
        ) : status === "duplicate" ? (
          <>
            <ResultHeading problem>Already used</ResultHeading>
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
          <ResultHeading>This receipt was removed</ResultHeading>
        )}
      </div>
      <div className="grid gap-2">
        <Link href="/scan" className={buttonVariants({ size: "lg" })}>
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
function Screen({ photo, photoLast, children }: { photo: string | null; photoLast?: boolean; children: ReactNode }) {
  return (
    <div className="grid items-start gap-6 md:grid-cols-2 md:gap-10">
      {photo && (
        <div className={`min-w-0 md:sticky md:top-6 ${photoLast ? "max-md:order-last" : ""}`}>
          <ZoomPhoto key={String(photoLast)} src={photo} />
        </div>
      )}
      <div className="grid min-w-0 gap-5">{children}</div>
    </div>
  );
}

export default function ReceiptPage({ params }: PageProps<"/scan/[id]">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Receipt params={params} />
    </Suspense>
  );
}
