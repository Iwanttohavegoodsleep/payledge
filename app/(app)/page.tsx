import { Suspense } from "react";
import { OwnerNav } from "@/components/owner-nav";
import { requireMember } from "@/lib/auth/member";

async function Home() {
  const { name, role, store } = await requireMember();
  const owner = role === "owner";
  return (
    <>
      {owner && <OwnerNav current="/" />}
      <div className="grid gap-1.5">
        {!owner && <p className="text-muted-foreground wrap-anywhere">{name}</p>}
        <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
        <p className="text-muted-foreground">{owner ? "No receipts yet." : "You have no receipts yet."}</p>
      </div>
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
