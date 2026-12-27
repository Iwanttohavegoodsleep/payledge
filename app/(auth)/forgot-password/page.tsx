import type { Metadata } from "next";
import { forgotPassword } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";

export const metadata: Metadata = { title: "Forgot your password? | Payledge" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage
      title="Forgot your password?"
      intro="We'll email you a link to choose a new one."
      links={[["Back to sign in", "/sign-in"]]}
    >
      <AuthForm action={forgotPassword} button="Email me a link" busy="Sending" email />
    </AuthPage>
  );
}
