import { Suspense } from "react";
import { signOut } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { ReloadOnBack } from "@/components/reload-on-back";
import { TopNav } from "@/components/top-nav";
import { getMember } from "@/lib/auth/member";
import { requireUser } from "@/lib/auth/user";

async function Account() {
  const { email } = await requireUser();
  const member = await getMember();
  const owner = member?.role === "owner";
  return (
    <>
      {owner && <TopNav />}
      {/* An owner's phone has no room for it beside the pages. */}
      <span className={`min-w-0 flex-1 truncate text-right text-xs text-muted-foreground ${owner ? "max-md:invisible" : ""}`}>
        {member && !owner ? member.name : email}
      </span>
      <AuthForm action={signOut} button="Sign out" busy="Signing out" quiet />
    </>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col md:bg-canvas md:p-6">
      <ReloadOnBack />
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col bg-background md:rounded-xl md:px-3.5">
        <header className="flex min-h-17 items-center gap-2 px-4.5 py-3 md:gap-4">
          <span className="font-medium">Payledge</span>
          <Suspense fallback={null}>
            <Account />
          </Suspense>
        </header>
        <main className="flex w-full flex-1 flex-col px-4.5 pt-3 pb-6">{children}</main>
      </div>
    </div>
  );
}
