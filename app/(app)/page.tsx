import { Suspense } from "react";
import { requireUser } from "@/lib/auth/user";

async function Home() {
  await requireUser();
  return (
    <div className="grid gap-1.5">
      <h1 className="text-lg font-medium tracking-tight">Your account is ready</h1>
      <p className="text-muted-foreground">Setting up your store comes next.</p>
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
