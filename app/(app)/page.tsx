import { Camera } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { OwnerNav } from "@/components/owner-nav";
import { Unfinished } from "@/components/unfinished";
import { requireMember } from "@/lib/auth/member";

async function Home() {
  const { userId, name, role, store } = await requireMember();
  const owner = role === "owner";
  return (
    <>
      {owner && <OwnerNav current="/" />}
      <div className="grid gap-1.5">
        {!owner && <p className="text-muted-foreground wrap-anywhere">{name}</p>}
        <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
        <p className="text-muted-foreground">Scan a receipt to read and save it.</p>
      </div>
      <Unfinished userId={userId} timezone={store.timezone} />
      <Link
        href="/scan"
        aria-label="Scan a receipt"
        className="sticky bottom-6 mt-auto grid size-16 place-items-center self-center rounded-full bg-primary text-primary-foreground transition-colors duration-[140ms] hover:bg-primary/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none"
      >
        <Camera aria-hidden className="size-7" />
      </Link>
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Home />
    </Suspense>
  );
}
