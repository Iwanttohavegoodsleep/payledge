import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/account-menu";
import { Brand } from "@/components/brand";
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
      <AccountMenu email={email} member={member ? { name: member.name, owner, store: member.store.name } : undefined} />
    </>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex flex-1 flex-col md:bg-canvas md:p-6">
      <ReloadOnBack />
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col bg-background md:rounded-xl md:px-3.5">
        <header className="flex min-h-17 items-center gap-2 px-4.5 py-3 md:gap-4">
          <Link href="/" className="flex min-h-11 shrink-0 items-center rounded-lg focus-visible:outline-2 focus-visible:outline-ring">
            <Brand />
          </Link>
          <Suspense fallback={null}>
            <Account />
          </Suspense>
        </header>
        <main className="flex w-full flex-1 flex-col px-4.5 pt-3 pb-6">{children}</main>
      </div>
    </div>
  );
}
