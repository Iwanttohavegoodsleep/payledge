import type { Metadata } from "next";
import { signUp } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";

export const metadata: Metadata = { title: "Create an account | Payledge" };

export default function SignUpPage() {
  return (
    <AuthPage
      title="Create an account"
      intro="For store owners. Cashiers get an invitation from their owner."
      links={[["I already have an account", "/sign-in"]]}
    >
      <AuthForm action={signUp} button="Create account" busy="Creating account" email password="new" />
    </AuthPage>
  );
}
