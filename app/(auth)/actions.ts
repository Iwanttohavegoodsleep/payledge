"use server";

import type { AuthError } from "@supabase/supabase-js";
import { headers } from "next/headers";
import type { FormState } from "@/components/auth-form";
import { authMessage, passwordProblem } from "@/lib/auth/messages";
import { readMember } from "@/lib/auth/read-member";
import { getUser } from "@/lib/auth/user";
import { startDemo } from "@/lib/demo-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

function failed(error: AuthError, email?: string): FormState {
  // Never log the error itself: it can hold the email address.
  if (!error.code || error.status === 500) console.error("Sign-in service failed:", error.name, error.code);
  return { error: authMessage(error.code), values: email ? { email } : undefined };
}

/** This site's address, for links in mail. Supabase uses its own `site_url` if the address is not on its list. */
const origin = async () => (await headers()).get("origin") ?? undefined;

const checkMail = "Open it within an hour to finish. If nothing arrives in a few minutes, check your spam folder, then try again.";

/** These errors would tell a stranger that an address has an account, so people see the normal answer instead. */
function mustHide(error: AuthError | null) {
  if (error?.code === "over_email_send_rate_limit") console.error("An email was not sent: too many at once.");
  return error?.code === "over_email_send_rate_limit" || error?.code === "user_already_exists";
}

export async function signUp(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  const password = text(form, "password");
  if (!email) return { error: "Type your email address.", field: "email" };
  const problem = passwordProblem(password);
  if (problem) return { error: problem, field: "password", values: { email } };

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: await origin() } });
  if (error && !mustHide(error)) return failed(error, email);
  return { notice: `We sent a link to ${email}, unless it already has an account. ${checkMail}` };
}

export async function signIn(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  if (!email) return { error: "Type your email address.", field: "email" };
  const supabase = await createClient();

  if (form.get("intent") === "resend") {
    const options = { emailRedirectTo: await origin() };
    const { error } = await supabase.auth.resend({ type: "signup", email, options });
    if (error && !mustHide(error)) return { ...failed(error, email), offerResend: true };
    return { notice: `We sent a new link to ${email}. ${checkMail}` };
  }

  const password = text(form, "password");
  if (!password) return { error: "Type your password.", field: "password", values: { email } };
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { ...failed(error, email), offerResend: error.code === "email_not_confirmed" };
  return { go: "/" };
}

export async function forgotPassword(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, "email").trim();
  if (!email) return { error: "Type your email address.", field: "email" };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: await origin() });
  if (error && !mustHide(error)) return failed(error, email);
  return { notice: `If ${email} has an account, a link is on its way. ${checkMail}` };
}

/**
 * Uses the link from the mail, and always sets the password with it. Anyone can sign up with another person's address,
 * and Supabase keeps the first password, so only the person who got the mail may choose the one that works.
 */
export async function confirmLink(_: FormState, form: FormData): Promise<FormState> {
  const type = form.get("type");
  const password = text(form, "password");
  const problem = passwordProblem(password);
  if (problem) return { error: problem, field: "password" };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: text(form, "token_hash"),
    type: type === "recovery" || type === "invite" ? type : "email",
  });
  if (error) return failed(error);

  const saved = await supabase.auth.updateUser({ password });
  if (saved.error && saved.error.code !== "same_password") {
    failed(saved.error);
    await supabase.auth.signOut();
    return { error: "We couldn't save your password, and the link is used up. Ask for a new one with Forgot your password?" };
  }

  // A session from a link may change the password without the current one. Replace it with a normal session.
  const normal = await supabase.auth.signInWithPassword({ email: data.user?.email ?? "", password });
  if (normal.error) {
    failed(normal.error);
    await supabase.auth.signOut();
    return { go: "/sign-in" };
  }
  // Ends the link's session, and whoever knew the old password.
  const others = await supabase.auth.signOut({ scope: "others" });
  if (others.error) {
    failed(others.error);
    return { notice: "Your password is saved, but your other devices are still signed in. Reset your password again to sign them out." };
  }
  return { go: "/" };
}

/** Signs a visitor in to a new demo store of their own. In a demo already, they get a new one, as it was at the start. */
export async function tryDemo(): Promise<FormState> {
  const supabase = await createClient();
  const user = await getUser();
  // Never takes someone out of their own account.
  if (user && !(await readMember(supabase, user.id))?.store.demo) return { go: "/" };

  const login = await startDemo(createAdminClient()).catch((error: Error) => {
    console.error("The demo did not start:", error.message);
    return null;
  });
  if (login === "busy") return { error: "Many people are trying the demo now. Try again in an hour." };
  if (!login) return { error: authMessage(undefined) };
  const { error } = await supabase.auth.signInWithPassword(login);
  return error ? failed(error) : { go: "/" };
}

export async function signOut(): Promise<FormState> {
  const supabase = await createClient();
  // Only this device. The owner's other phone keeps working.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  return error ? failed(error) : { go: "/sign-in" };
}
