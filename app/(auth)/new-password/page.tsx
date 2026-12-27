import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { newPassword } from "@/app/(auth)/actions";
import { AuthForm } from "@/components/auth-form";
import { AuthPage } from "@/components/auth-page";
import { requireUser } from "@/lib/auth/user";

export const metadata: Metadata = { title: "Choose a new password | Payledge" };

async function NewPasswordForm() {
  // Supabase refuses the change without a link from the mail. Send people to get one instead of showing that error.
  if (!(await requireUser()).cameFromEmail) redirect("/forgot-password");
  return <AuthForm action={newPassword} button="Save password" busy="Saving" password="new" />;
}

export default function NewPasswordPage() {
  return (
    <AuthPage title="Choose a new password" intro="This signs you out on your other devices.">
      <Suspense fallback={<p className="text-muted-foreground">Loading</p>}>
        <NewPasswordForm />
      </Suspense>
    </AuthPage>
  );
}
