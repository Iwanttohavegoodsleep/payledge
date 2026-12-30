"use client";

import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";

/** A white sheet under the button that opened it. It leaves the page when it is closed, and hides when the button does. */
export function PopoverSheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Portal>
      <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-20 data-anchor-hidden:invisible">
        <Popover.Popup
          aria-label={label}
          className="max-h-(--available-height) max-w-(--available-width) overflow-y-auto rounded-xl border bg-popover p-3 shadow-lg focus-visible:outline-none"
        >
          {children}
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}
