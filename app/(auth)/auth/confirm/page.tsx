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
      title={recovery ? "Reset your password" : "Confirm your email"}
      intro={recovery ? "Press the button to choose a new password." : "Press the button to finish and sign in."}
      links={recovery ? [["Get a new link", "/forgot-password"]] : [["Sign in to get a new link", "/sign-in"]]}
    >
      <AuthForm
        action={confirmLink}
        button={recovery ? "Choose a new password" : "Confirm my email"}
        busy="Checking"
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
