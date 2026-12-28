import { Search, X } from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Searches receipts across all days by reference number (ignores spaces and dashes). */
export function ReceiptSearch({ query, day }: { query: string; day: string }) {
  return (
    <form action="/" method="get" className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
        <label htmlFor="receipt-search" className="sr-only">
          Search by reference number
        </label>
        <Input
          id="receipt-search"
          name="q"
          type="search"
          defaultValue={query}
          placeholder="Search reference number"
          autoComplete="off"
          spellCheck={false}
          className="pl-9 tabular-nums"
        />
      </div>
      <Button type="submit" variant="secondary" size="lg">
        Search
      </Button>
      {query && (
        <Link href={`/?day=${day}`} className={buttonVariants({ variant: "ghost", size: "lg" })}>
          <X aria-hidden />
          Clear
        </Link>
      )}
    </form>
  );
}
