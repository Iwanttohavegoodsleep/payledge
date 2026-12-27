"use server";

import type { FormState } from "@/components/auth-form";
import { requireUser } from "@/lib/auth/user";
import { nameProblem } from "@/lib/names";
import { createClient } from "@/lib/supabase/server";

export async function createStore(_: FormState, form: FormData): Promise<FormState> {
  await requireUser();
  const store = String(form.get("store") ?? "").trim();
  const owner = String(form.get("owner") ?? "").trim();
  const values = { store, owner };
  const storeProblem = nameProblem(store, "the name of your store");
  if (storeProblem) return { error: storeProblem, field: "store", values };
  const ownerProblem = nameProblem(owner, "your name");
  if (ownerProblem) return { error: ownerProblem, field: "owner", values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_store", { store_name: store, owner_name: owner });
  // Already in a store, for example from another tab. The home page shows it.
  if (error && error.code !== "23505") {
    console.error("Making a store failed:", error.code);
    return { error: "We couldn't make your store. Try again in a minute.", values };
  }
  return { go: "/" };
}
