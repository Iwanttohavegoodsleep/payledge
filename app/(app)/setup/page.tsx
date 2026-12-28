import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { tryDemo } from "@/app/(auth)/actions";
import { createStore } from "@/app/(app)/setup/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { getMember } from "@/lib/auth/member";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set up your store | Payledge" };

async function Setup() {
  if (await getMember()) redirect("/");
  // The session of a visitor works for up to an hour after their demo store was deleted.
  if ((await requireUser()).demo) {
    return (
      <AuthPage title="This demo has ended" intro="A demo store is deleted after a day. You can open a new one.">
        <AuthForm action={tryDemo} button="Start over" busy="Starting over" />
      </AuthPage>
    );
  }
  const { data: turnedOff, error } = await (await createClient()).rpc("am_i_turned_off");
  if (error) throw new Error(`Could not check the member: ${error.code}`);
  if (turnedOff) {
    return <AuthPage title="Your access is turned off" intro="Ask the owner of your store to turn it on again." />;
  }
  return (
    <AuthPage title="Set up your store" intro="You can invite your cashiers after this.">
      <AuthForm
        action={createStore}
        button="Create store"
        busy="Creating store"
        names={[
          { name: "store", label: "Store name", autoComplete: "organization" },
          { name: "owner", label: "Your name, as your cashiers know you", autoComplete: "name" },
        ]}
      />
    </AuthPage>
  );
}

export default function SetupPage() {
  return (
    <div className="mx-auto w-full max-w-sm pt-6 md:pt-16">
      <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
        <Setup />
      </Suspense>
    </div>
  );
}
