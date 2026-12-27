import { Suspense } from "react";
import { requireMember } from "@/lib/auth/member";

async function Home() {
  const { store } = await requireMember();
  return (
    <div className="grid gap-1.5">
      <h1 className="text-lg font-medium tracking-tight wrap-anywhere">{store.name}</h1>
      <p className="text-muted-foreground">No receipts yet.</p>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Home />
    </Suspense>
  );
}
