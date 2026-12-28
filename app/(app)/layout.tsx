import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { ReloadOnBack } from "@/components/reload-on-back";
import { requireUser } from "@/lib/auth/user";

async function Account() {
  const { email, demo } = await requireUser();
  return (
    <>
      <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground">{demo ? "Demo" : email}</span>
      <AuthForm action={signOut} button={demo ? "Leave the demo" : "Sign out"} busy={demo ? "Leaving" : "Signing out"} quiet />
    </>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <ReloadOnBack />
      <header className="mx-auto flex min-h-17 w-full max-w-5xl items-center gap-4 px-4.5 py-3">
        <span className="font-medium">Payledge</span>
        <Suspense fallback={null}>
          <Account />
        </Suspense>
      </header>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4.5 py-6">{children}</main>
    </>
  );
}
