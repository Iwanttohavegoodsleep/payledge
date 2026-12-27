import type { Metadata } from "next";
import { Suspense } from "react";
import { confirmLink } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";

// The address holds the code from the mail, so don't pass it on to other sites.
export const metadata: Metadata = { title: "Confirm | Payledge", referrer: "no-referrer" };

const forgot = ["Forgot your password?", "/forgot-password"] as const;

const pages = {
  email: {
    title: "Confirm your email",
    intro: "Type your password again to finish.",
    button: "Confirm my email",
    links: [["Sign in to get a new link", "/sign-in"], forgot],
  },
  recovery: {
    title: "Choose a new password",
    intro: "Your other devices are signed out within an hour.",
    button: "Save password",
    links: [forgot],
  },
  invite: {
    title: "Join your store",
    intro: "Choose a password. You sign in with it and your email from now on.",
    button: "Join",
    // The same mail as for a forgotten password. It also works for someone who has not joined yet.
    links: [["Get a new link", "/forgot-password"], ["Sign in", "/sign-in"]],
  },
} as const;

const isType = (type: unknown): type is keyof typeof pages => typeof type === "string" && Object.hasOwn(pages, type);

/** Needs a press: mail apps open links to scan them, which would use up the code. */
async function Confirm({ searchParams }: Pick<PageProps<"/auth/confirm">, "searchParams">) {
  const { token_hash, type } = await searchParams;
  if (typeof token_hash !== "string" || !token_hash.trim() || !isType(type)) {
    return (
      <AuthPage
        title="This link is not complete"
        intro="Open it from the email again, or sign in to get a new one."
        links={[["Sign in", "/sign-in"], forgot]}
      />
    );
  }
  const { title, intro, button, links } = pages[type];
  return (
    <AuthPage title={title} intro={intro} links={links}>
      <AuthForm action={confirmLink} button={button} busy="Saving" password="new" hidden={{ token_hash, type }} />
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
