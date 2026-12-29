"use client";

import { unstable_isUnrecognizedActionError, unstable_rethrow } from "next/navigation";
import { startTransition, useEffect, useRef } from "react";
import { reloadPage } from "@/app/(app)/actions";

const every = 15_000;

/**
 * Loads the page's data again every 15 seconds while someone looks at it, and when they come back to it with the Back
 * button or from another app. Other phones save receipts too.
 */
export function KeepFresh() {
  const seen = useRef(false);
  const busy = useRef(false);
  useEffect(() => {
    const reload = () => {
      if (busy.current || document.visibilityState !== "visible") return;
      busy.current = true;
      startTransition(async () => {
        try {
          // Not `router.refresh()`: without a connection, that replaces the page with the browser's error page.
          await reloadPage();
        } catch (error) {
          // Such as going to the sign-in page.
          unstable_rethrow(error);
          // A new version of the app is online, and this page is from before it.
          if (unstable_isUnrecognizedActionError(error)) window.location.reload();
          // Nobody asked for this, so a bad connection shows nothing. The next one tries again.
        } finally {
          busy.current = false;
        }
      });
    };
    // Next.js keeps a page that was left, and runs this again when it is shown.
    if (seen.current) reload();
    seen.current = true;
    const timer = window.setInterval(reload, every);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reload);
    };
  }, []);
  return null;
}
