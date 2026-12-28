import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/** Someone's place in their store, or null. Kept apart from member.ts because tests can't load `next/navigation`. */
export async function readMember(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase
    .from("store_members")
    .select("role, display_name, stores (id, name, timezone, demo)")
    .eq("user_id", userId)
    .maybeSingle();
  // Without this, a database that is down would look like a person without a store.
  if (error) throw new Error(`Could not read the member: ${error.code}`);
  return data && { userId, name: data.display_name, role: data.role, store: data.stores };
}
