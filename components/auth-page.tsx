import Link from "next/link";

/** A heading, a form and the ways out of it. */
export function AuthPage({ title, intro, links = [], children }: {
  title: string;
  intro?: string;
  links?: readonly (readonly [label: string, href: "/sign-in" | "/sign-up" | "/forgot-password"])[];
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="grid gap-6">
        <div className="grid gap-1.5">
          <h1 className="text-lg font-medium tracking-tight">{title}</h1>
          {intro && <p className="text-muted-foreground">{intro}</p>}
        </div>
        {children}
      </div>
      {links.length > 0 && (
        <nav aria-label="Account" className="grid justify-items-start">
          {links.map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="flex min-h-11 items-center underline decoration-faint underline-offset-4 hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-ring"
            >
              {label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
