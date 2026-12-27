import type { Metadata } from "next";
import { Suspense } from "react";
import { confirmLink } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";

// The address holds the code from the mail, so don't pass it on to other sites.
export const metadata: Metadata = { title: "Confirm | Payledge", referrer: "no-referrer" };

/** Needs a press: mail apps open links to scan them, which would use up the code. */
async function Confirm({ searchParams }: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const { token_hash, type } = await searchParams;
  if (typeof token_hash !== "string" || (type !== "email" && type !== "recovery")) {
    return (
      <AuthPage
        title="This link is not complete"
        intro="Open it from the email again, or sign in to get a new one."
        links={[["Sign in", "/sign-in"]]}
      />
    );
  }
  const recovery = type === "recovery";
  return (
    <AuthPage
      title={recovery ? "Choose a new password" : "Confirm your email"}
      intro={recovery ? "Your other devices are signed out within an hour." : "Type your password again to finish."}
      links={recovery ? [["Forgot your password?", "/forgot-password"]] : [["Sign in to get a new link", "/sign-in"], ["Forgot your password?", "/forgot-password"]]}
    >
      <AuthForm
        action={confirmLink}
        button={recovery ? "Save password" : "Confirm my email"}
        busy="Saving"
        password="new"
        hidden={{ token_hash, type }}
      />
    </AuthPage>
  );
}

export default function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
      <Confirm searchParams={searchParams} />
    </Suspense>
  );
}
