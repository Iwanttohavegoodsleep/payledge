"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

const few = 8;

/** The first rows of a list, and the rest after a press, so a long list does not hide what comes after it. */
export function ShowAll({ rows }: { rows: ReactNode[] }) {
  const [all, setAll] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  // Next.js keeps a page that was left. Start again when someone comes back.
  useLayoutEffect(() => () => setAll(false), []);
  // One or two more rows take no more room than the button.
  const short = !all && rows.length > few + 2;
  return (
    <>
      <ul ref={list} className="grid grid-cols-1 divide-y">
        {short ? rows.slice(0, few) : rows}
      </ul>
      {short && (
        <Button
          variant="secondary"
          className="justify-self-start"
          onClick={() => {
            setAll(true);
            // The button is gone. Go on at the first new row.
            requestAnimationFrame(() => list.current?.children[few]?.querySelector("a")?.focus({ preventScroll: true }));
          }}
        >
          Show all {rows.length}
        </Button>
      )}
    </>
  );
}
