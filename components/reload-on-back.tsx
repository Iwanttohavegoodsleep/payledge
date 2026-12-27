"use client";

import { useEffect } from "react";

/** The Back button can bring back a saved copy of a page, also after sign-out. Load it again, so the server checks. */
export function ReloadOnBack() {
  useEffect(() => {
    const check = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", check);
    return () => window.removeEventListener("pageshow", check);
  }, []);
  return null;
}
