"use client";

import { Popover } from "@base-ui/react/popover";
import { ChevronDown } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { changePassword, signOut } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { PopoverSheet } from "@/components/ui/popover";

type Props = {
  email: string;
  /** Nothing for someone without a store, or whose access is turned off. */
  member?: { name: string; owner: boolean; store: string };
};

const Initial = ({ of }: { of: string }) => (
  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-primary font-medium text-primary-foreground uppercase">
    {Array.from(of.trim())[0]}
  </span>
);

/** Who is signed in, on this shared phone or computer, and what they can do with their account. */
export function AccountMenu({ email, member }: Props) {
  const name = member?.name ?? email;
  const [open, setOpen] = useState(false);
  // This stays when the page changes. Close it, also after the Back button and on another day.
  const page = `${usePathname()}?${useSearchParams()}`;
  const [openedOn, setOpenedOn] = useState(page);
  if (openedOn !== page) {
    setOpenedOn(page);
    setOpen(false);
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        className={`ml-auto flex min-h-11 md:-mr-2.5 min-w-0 items-center gap-2 rounded-full p-1.5 pr-2.5 transition-colors duration-[140ms] hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring data-popup-open:bg-muted md:hover:bg-background md:data-popup-open:bg-background motion-reduce:transition-none ${member?.owner ? "max-md:-mr-1.5 max-md:pr-1.5" : ""}`}
      >
        <Initial of={name} />
        <span className="sr-only">Account, </span>
        {/* An owner's phone has no room for the name beside the pages. */}
        <span className={`truncate ${member?.owner ? "max-md:sr-only" : ""}`}>{name}</span>
        <ChevronDown aria-hidden className={`size-4 shrink-0 text-muted-foreground ${member?.owner ? "max-md:hidden" : ""}`} />
      </Popover.Trigger>
      <PopoverSheet label="Account">
        <div className="grid w-68 max-w-full gap-4 p-1">
          <div className="grid gap-0.5">
            <p className="text-base font-medium wrap-anywhere">{name}</p>
            {member && <p className="text-muted-foreground wrap-anywhere">{email}</p>}
            {member && (
              <p className="text-muted-foreground wrap-anywhere">
                {member.owner ? "Owner" : "Cashier"} at {member.store}
              </p>
            )}
          </div>
          <div className="grid gap-2">
            <AuthForm action={changePassword} button="Change password" busy="Sending a link" quiet />
            <AuthForm action={signOut} button="Sign out" busy="Signing out" />
          </div>
        </div>
      </PopoverSheet>
    </Popover.Root>
  );
}
