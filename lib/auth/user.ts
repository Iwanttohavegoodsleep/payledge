import "server-only";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

/** The signed-in person, or null. Checks the token, unlike getSession(), which trusts the cookie. */
export const getUser = cache(async () => {
  // Supabase compares the token with the clock, which Next.js allows only during a real visit, not a prefetch.
  await connection();
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data) return null;
  return { id: data.claims.sub, email: data.claims.email ?? "" };
});

/** Use this in every page and action that needs a signed-in person. A layout does not run again on each visit. */
export async function requireUser() {
  return (await getUser()) ?? redirect("/sign-in");
}
