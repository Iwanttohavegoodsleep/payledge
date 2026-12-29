import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseEnv } from "@/lib/supabase/env";

const { url, key } = supabaseEnv();
if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) throw new Error("These tests only run on the local database.");

// Running the tests often must not use up the limit of the day.
process.env.AI_READS_PER_DAY = "1000000";

export const admin = createAdminClient();

/** Not signed in. */
export const visitor = () =>
  createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

/** A new person who is signed in and has no store. `client` is what their browser can do. */
export async function makePerson() {
  const login = { email: `${randomUUID()}@example.com`, password: randomUUID() };
  const created = await admin.auth.admin.createUser({ ...login, email_confirm: true });
  if (created.error) throw created.error;
  const client = visitor();
  const { error } = await client.auth.signInWithPassword(login);
  if (error) throw error;
  return { id: created.data.user.id, client };
}

/** A new store with an owner and a cashier, both signed in. */
export async function makeStore(name = "Test store") {
  const [owner, cashier] = await Promise.all([makePerson(), makePerson()]);
  const { data: id, error } = await owner.client.rpc("create_store", { store_name: name, owner_name: "Owner" });
  if (error) throw error;
  const added = await admin
    .from("store_members")
    .insert({ user_id: cashier.id, store_id: id, role: "cashier", display_name: "Cashier" });
  if (added.error) throw added.error;
  return { id, owner, cashier };
}

/** Two stores that must never see each other. */
export async function makeTwoStores() {
  const [a, b] = await Promise.all([makeStore("Store A"), makeStore("Store B")]);
  return { a, b };
}
