"use client";

import { useEffect, useRef } from "react";

/** Takes the focus when it appears, so a screen reader says how it ended after the form is gone. */
export function ResultHeading({ children, problem }: { children: string; problem?: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      className={`text-lg font-medium tracking-tight focus-visible:outline-none ${problem ? "text-destructive" : ""}`}
    >
      {children}
    </h1>
  );
}
