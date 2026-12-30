"use client";

import { Sheet } from "@/components/sheet";
import { Button } from "@/components/ui/button";

export default function AppError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <Sheet>
      <div className="grid justify-items-start gap-4">
        <div className="grid gap-1.5">
          <h1 className="text-lg font-medium tracking-tight">This page didn&apos;t load</h1>
          <p className="text-muted-foreground">Check your connection, then try again.</p>
        </div>
        <Button onClick={retry}>Try again</Button>
      </div>
    </Sheet>
  );
}
