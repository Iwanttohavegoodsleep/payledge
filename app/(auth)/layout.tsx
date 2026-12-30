import { Brand } from "@/components/brand";
import { ReceiptPaper } from "@/components/receipt-paper";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col md:items-center md:justify-center md:bg-canvas md:p-6">
      <div className="w-full bg-background md:max-w-md md:overflow-hidden md:rounded-xl">
        <div className="relative h-44 overflow-hidden bg-muted">
          <p className="absolute top-4 left-6 md:left-10">
            <Brand />
          </p>
          <div aria-hidden className="absolute top-13 left-1/2 -translate-x-[66%] -rotate-8">
            <ReceiptPaper provider="maya" paidWith="Maya" amount="₱1,250.00" reference="AB12 9981 04" />
          </div>
          <div aria-hidden className="absolute top-15 left-1/2 -translate-x-[34%] rotate-3">
            <ReceiptPaper provider="gcash" paidWith="GCash" amount="₱480.00" reference="5021 884 173 206" />
          </div>
        </div>
        <main className="flex w-full flex-col gap-6 px-6 pt-8 pb-12 md:px-10">{children}</main>
      </div>
    </div>
  );
}
