import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { signIn, tryDemo } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { getUser } from "@/lib/auth/user";

export const metadata: Metadata = { title: "Sign in | Payledge" };

async function SkipIfSignedIn() {
  if (await getUser()) redirect("/");
  return null;
}

export default function SignInPage() {
  return (
    <AuthPage title="Sign in" links={[["Forgot your password?", "/forgot-password"], ["Create an account", "/sign-up"]]}>
      <Suspense fallback={null}>
        <SkipIfSignedIn />
      </Suspense>
      <AuthForm action={signIn} button="Sign in" busy="Signing in" email password="current" />
      <section aria-labelledby="demo" className="grid gap-3 rounded-xl bg-muted p-5">
        <div className="grid gap-1">
          <h2 id="demo" className="font-medium">
            Just looking?
          </h2>
          <p className="text-muted-foreground">Open a store with made-up receipts. You don&apos;t need an account.</p>
        </div>
        <AuthForm action={tryDemo} button="Try the demo" busy="Opening the demo" onPanel />
      </section>
    </AuthPage>
  );
}
