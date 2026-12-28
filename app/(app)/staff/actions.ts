"use server";

import { refresh } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { FormState } from "@/components/auth-form";
import { requireMember } from "@/lib/auth/member";
import { authMessage } from "@/lib/auth/messages";
import { addCashier } from "@/lib/invite";
import { nameProblem } from "@/lib/names";
import { createAdminClient } from "@/lib/supabase/admin";

export async function inviteCashier(_: FormState, form: FormData): Promise<FormState> {
  const { role, store } = await requireMember();
  if (role !== "owner") redirect("/");
  // Or a visitor could send mail to anyone, and let them into a store that is deleted after a day.
  if (store.demo) return { error: "You can't invite people in the demo." };

  const name = String(form.get("name") ?? "").trim();
  const email = String(form.get("email") ?? "").trim();
  const values = { name, email };
  const problem = nameProblem(name, "the name of the cashier");
  if (problem) return { error: problem, field: "name", values };
  if (!email) return { error: "Type the cashier's email address.", field: "email", values };

  const misspelled: FormState = { error: authMessage("email_address_invalid"), field: "email", values };
  // Supabase accepts these, and then the mail can't be sent.
  if (/^\.|\.\.|\.@/.test(email)) return misspelled;

  const redirectTo = (await headers()).get("origin") ?? undefined;
  const code = await addCashier(createAdminClient(), { storeId: store.id, name, email, redirectTo });
  if (code === "email_exists") {
    return { error: "That email already has a Payledge account. Use another one.", field: "email", values };
  }
  if (code === "email_address_invalid" || code === "validation_failed") return misspelled;
  if (code) {
    console.error("An invite failed:", code);
    return { error: authMessage(code), values };
  }
  refresh();
  return { sent: `We sent an invite to ${email}. The link works for an hour.` };
}
