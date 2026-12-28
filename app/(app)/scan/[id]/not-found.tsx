import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function ReceiptNotFound() {
  return (
    <div className="grid justify-items-start gap-4">
      <div className="grid gap-1.5">
        <h1 className="text-lg font-medium tracking-tight">There is no receipt here</h1>
        <p className="text-muted-foreground">The link may be wrong, or the receipt belongs to someone else.</p>
      </div>
      <Link href="/scan" className={buttonVariants()}>
        Scan a receipt
      </Link>
    </div>
  );
}
