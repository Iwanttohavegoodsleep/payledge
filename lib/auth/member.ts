import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

/** The signed-in person's place in their store, or null if they have none or were turned off. */
export const getMember = cache(async () => {
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("store_members")
    .select("role, display_name, stores (id, name)")
    .eq("user_id", user.id)
    .maybeSingle();
  // Without this, a database that is down would look like a person without a store.
  if (error) throw new Error(`Could not read the member: ${error.code}`);
  return data && { userId: user.id, name: data.display_name, role: data.role, store: data.stores };
});

/** Use this in every page and action that belongs to a store. */
export async function requireMember() {
  return (await getMember()) ?? redirect("/setup");
}
