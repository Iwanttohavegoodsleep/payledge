import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { readMember } from "@/lib/auth/read-member";
import { requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

/** The signed-in person's place in their store, or null if they have none or were turned off. */
export const getMember = cache(async () => {
  const user = await requireUser();
  return readMember(await createClient(), user.id);
});

/** Use this in every page and action that belongs to a store. */
export async function requireMember() {
  return (await getMember()) ?? redirect("/setup");
}
