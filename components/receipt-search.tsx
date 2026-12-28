"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  query: string;
  /** The day to go back to after the search, or nothing for today. */
  day?: string;
};

/** Searches all days by reference number. Spaces and dashes don't matter. */
export function ReceiptSearch(props: Props) {
  // Starts again when the page is left, because staff share phones.
  const [visit, setVisit] = useState(0);
  useLayoutEffect(() => () => setVisit((number) => number + 1), []);
  return <Form key={`${visit} ${props.day} ${props.query}`} {...props} />;
}

function Form({ query, day }: Props) {
  const id = useId();
  return (
    <form action="/" method="get" role="search" className="flex flex-wrap items-center gap-2">
      {day && <input type="hidden" name="day" value={day} />}
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
        <label htmlFor={id} className="sr-only">
          Search by reference number
        </label>
        <Input
          id={id}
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
        <Link href={day ? `/?day=${day}` : "/"} className={buttonVariants({ variant: "ghost", size: "lg" })}>
          <X aria-hidden />
          Clear
        </Link>
      )}
    </form>
  );
}
