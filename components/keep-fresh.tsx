"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Loads the page's data again when someone comes back to it, with the Back button or from another app. The browser would
 * show the total as it was, and other phones save receipts too.
 */
export function KeepFresh() {
  const router = useRouter();
  const seen = useRef(false);
  useEffect(() => {
    // Next.js keeps a page that was left, and runs this again when it is shown.
    if (seen.current) router.refresh();
    seen.current = true;
    const check = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [router]);
  return null;
}
