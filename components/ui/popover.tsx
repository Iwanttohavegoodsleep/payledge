"use client";

import { Popover } from "@base-ui/react/popover";
import type { ReactNode } from "react";

/** A white sheet under the button that opened it. Its parts stay in the page when it is closed. */
export function PopoverSheet({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Popover.Portal keepMounted>
      <Popover.Positioner align="end" sideOffset={6} collisionPadding={12} className="z-20">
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
