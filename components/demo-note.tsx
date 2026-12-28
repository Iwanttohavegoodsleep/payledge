import { tryDemo } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";

/** On the home page of a demo store: what this is, and what to try. */
export function DemoNote() {
  return (
    <section aria-label="About the demo" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted p-5">
      <div className="grid max-w-xl gap-1">
        <p className="font-medium">You are Bea, the owner of a made-up store</p>
        <p className="text-muted-foreground">
          Press the camera button and scan a receipt, then find it in the list. Only you see this store, and it is deleted after a day.
        </p>
      </div>
      <AuthForm action={tryDemo} button="Start over" busy="Starting over" onPanel />
    </section>
  );
}
