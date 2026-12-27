import Link from "next/link";

const pages = [["Receipts", "/"], ["Staff", "/staff"]] as const;

/** The owner's pages. A page shows it, not the layout, because only the page knows for sure who is asking. */
export function OwnerNav({ current }: { current: (typeof pages)[number][1] }) {
  return (
    <nav aria-label="Pages" className="-mx-3.5 mb-6 flex gap-1">
      {pages.map(([label, href]) => (
        <Link
          key={href}
          href={href}
          aria-current={href === current ? "page" : undefined}
          className="flex min-h-11 items-center rounded-full px-3.5 text-muted-foreground transition-colors duration-[140ms] hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-secondary aria-[current=page]:text-foreground motion-reduce:transition-none"
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
