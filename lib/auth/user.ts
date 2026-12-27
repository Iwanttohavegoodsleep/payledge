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
  const { sub, email, amr = [] } = data.claims;
  // Anything but a password means they opened a link from their mail.
  const cameFromEmail = amr.some((entry) => (typeof entry === "string" ? entry : entry.method) !== "password");
  return { id: sub, email: email ?? "", cameFromEmail };
});

/** Use this in every page and action that needs a signed-in person. A layout does not run again on each visit. */
export async function requireUser() {
  return (await getUser()) ?? redirect("/sign-in");
}
