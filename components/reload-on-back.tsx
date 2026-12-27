"use client";

import { useEffect, useLayoutEffect, useRef } from "react";

/** Keeps the pages of a signed-in person from staying in the browser, because cashiers share phones. */
export function ReloadOnBack() {
  // The Back button can bring back a saved copy of a page, also after sign-out. Load it again, so the server checks.
  useEffect(() => {
    const check = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", check);
    return () => window.removeEventListener("pageshow", check);
  }, []);

  // When a session ends, Next.js shows the sign-in page and keeps this one hidden behind it. A full load removes it.
  const leaving = useRef<number>(undefined);
  useLayoutEffect(() => {
    // In development React leaves and comes back once at the start.
    window.clearTimeout(leaving.current);
    return () => {
      leaving.current = window.setTimeout(() => window.location.reload());
    };
  }, []);
  return null;
}
