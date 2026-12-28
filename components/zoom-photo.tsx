"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";

/** A receipt photo that can be made bigger and moved around. Pinching also works, because the page allows it. */
export function ZoomPhoto({ src }: { src: string }) {
  const [big, setBig] = useState(false);
  return (
    <div className="grid min-w-0 gap-2 rounded-xl bg-muted p-3">
      <div
        className="flex h-[38svh] overflow-auto rounded-lg focus-visible:outline-2 focus-visible:outline-ring md:h-[70svh]"
        {...(big && { tabIndex: 0, role: "region", "aria-label": "Receipt photo, zoomed in" })}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- a private link that ends after 5 minutes, already small */}
        <img src={src} alt="The receipt photo" className={big ? "m-auto w-[220%] max-w-none shrink-0" : "m-auto max-h-full max-w-full"} />
      </div>
      <Button variant="outline" onClick={() => setBig(!big)}>
        {big ? "Zoom out" : "Zoom in"}
      </Button>
    </div>
  );
}
