import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { scanSample } from "@/app/(app)/scan/actions";
import { DemoSamples } from "@/components/demo-samples";
import { ReceiptPhoto } from "@/components/receipt-photo";
import { buttonVariants } from "@/components/ui/button";
import { requireMember } from "@/lib/auth/member";

export const metadata: Metadata = { title: "Scan a receipt | Payledge" };

async function Scan() {
  const { store } = await requireMember();
  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-lg font-medium tracking-tight">Scan a receipt</h1>
        <Link href="/" className={buttonVariants({ variant: "ghost", className: "-mr-4.5" })}>
          Back
        </Link>
      </div>
      {store.demo ? <DemoSamples scan={scanSample} /> : <ReceiptPhoto />}
    </div>
  );
}

export default function ScanPage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Scan />
    </Suspense>
  );
}
