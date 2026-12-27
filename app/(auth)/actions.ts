"use server";

import type { AuthError } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { authMessage, passwordProblem } from "@/lib/auth/messages";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

export type AuthState = {
  error?: string;
  /** The field the error is about. */
  field?: "email" | "password";
  /** Replaces the form: what happens next. */
  notice?: string;
  email?: string;
  offerResend?: boolean;
  /** Where to go now, with a full page load, so nothing typed stays in a hidden page. */
  go?: string;
};

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function failed(error: AuthError, email?: string): AuthState {
  // Never log the error itself: it can hold the email address.
  if (!error.code || error.status === 500) console.error("Sign-in service failed:", error.name, error.code);
  return { error: authMessage(error.code), email };
}

/** This site's address, for links in mail. Supabase uses its own `site_url` if the address is not on its list. */
const origin = async () => (await headers()).get("origin") ?? undefined;

const checkMail = (email: string) =>
  `We sent a link to ${email}. Open it within an hour to finish. If nothing arrives in a few minutes, check your spam folder.`;

export async function signUp(_: AuthState, form: FormData): Promise<AuthState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  if (!email) return { error: "Type your email address.", field: "email" };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, field: "password", email };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: await origin() } });
  if (error) return failed(error, email);
  // Supabase answers the same for an address that already has an account. Don't add a hint.
  return { notice: checkMail(email) };
}

export async function signIn(_: AuthState, form: FormData): Promise<AuthState> {
  const email = text(form, "email").trim();
  if (!email) return { error: "Type your email address.", field: "email" };
  const supabase = await createClient();

  if (form.get("intent") === "resend") {
    const options = { emailRedirectTo: await origin() };
    const { error } = await supabase.auth.resend({ type: "signup", email, options });
    return error ? { ...failed(error, email), offerResend: true } : { notice: checkMail(email) };
  }

  const password = text(form, "password");
  if (!password) return { error: "Type your password.", field: "password", email };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ...failed(error, email), offerResend: error.code === "email_not_confirmed" };
  return { go: "/" };
}

export async function forgotPassword(_: AuthState, form: FormData): Promise<AuthState> {
  const email = text(form, "email").trim();
  if (!email) return { error: "Type your email address.", field: "email" };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: await origin() });
  // Only an address with an account can reach the mail limit, so saying it would show who has one.
  if (error && error.code !== "over_email_send_rate_limit") return failed(error, email);
  return {
    notice: `If ${email} has an account, a link is on its way. Open it within an hour to choose a new password. If nothing arrives in a few minutes, check your spam folder, then try again.`,
  };
}

export async function confirmLink(_: AuthState, form: FormData): Promise<AuthState> {
  const recovery = form.get("type") === "recovery";
  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: text(form, "token_hash"),
    type: recovery ? "recovery" : "email",
  });
  if (error) return failed(error);
  return { go: recovery ? "/new-password" : "/" };
}

export async function newPassword(_: AuthState, form: FormData): Promise<AuthState> {
  await requireUser();
  const password = text(form, "password");
  const problem = passwordProblem(password);
  if (problem) return { error: problem, field: "password" };

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return failed(error);
  // Whoever knew the old password must not stay signed in somewhere else.
  const others = await supabase.auth.signOut({ scope: "others" });
  if (others.error) console.error("Other devices stayed signed in:", others.error.code);
  return { go: "/" };
}

export async function signOut(): Promise<AuthState> {
  const supabase = await createClient();
  // Only this device. The owner's other phone keeps working.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return error ? failed(error) : { go: "/sign-in" };
}
