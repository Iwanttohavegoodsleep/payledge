"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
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
          className="rounded-full border-transparent bg-muted pr-4 pl-11 tabular-nums"
        />
        <button
          type="submit"
          aria-label="Search"
          className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-full text-muted-foreground transition-colors duration-[140ms] hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
        >
          <Search aria-hidden className="size-4" />
        </button>
      </div>
      {query && (
        <Link href={day ? `/?day=${day}` : "/"} className={buttonVariants({ variant: "ghost" })}>
          <X aria-hidden />
          Clear
        </Link>
      )}
    </form>
  );
}
