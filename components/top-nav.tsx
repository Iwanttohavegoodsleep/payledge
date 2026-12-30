"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const pages = [["Receipts", "/"], ["Staff", "/staff"]] as const;

/** The owner's pages. Each page checks for itself who is asking. */
export function TopNav() {
  const path = usePathname();
  return (
    <nav aria-label="Pages" className="flex gap-0.5">
      {pages.map(([label, href]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === path ? "page" : undefined}
          className="flex min-h-11 items-center rounded-full px-3.5 text-muted-foreground transition-colors duration-[140ms] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-secondary aria-[current=page]:text-foreground md:aria-[current=page]:bg-background motion-reduce:transition-none"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
