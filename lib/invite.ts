import type { createAdminClient } from "@/lib/supabase/admin";

type Invite = { storeId: string; name: string; email: string; redirectTo?: string };

/**
 * Makes a login, puts it in the store and sends the mail, or leaves nothing behind. Returns an error code, or null.
 * Check first that the caller owns the store.
 */
export async function inviteCashier(admin: ReturnType<typeof createAdminClient>, { storeId, name, email, redirectTo }: Invite) {
  // `inviteUserByEmail` would also take over someone who signed up and did not confirm. This refuses every known address.
  const created = await admin.auth.admin.createUser({ email });
  if (created.error) return created.error.code ?? "unknown";
  const id = created.data.user.id;

  const saved = await admin
    .from("store_members")
    .insert({ user_id: id, store_id: storeId, role: "cashier", display_name: name.trim() });
  const failed = saved.error ?? (await admin.auth.admin.inviteUserByEmail(email, { redirectTo })).error;
  if (!failed) return null;

  // The member first: the database refuses to delete a login that is in a store.
  const member = await admin.from("store_members").delete().eq("user_id", id);
  const login = await admin.auth.admin.deleteUser(id);
  if (member.error || login.error) console.error("A failed invite was not cleaned up:", id, member.error?.code, login.error?.code);
  return failed.code ?? "unknown";
}
