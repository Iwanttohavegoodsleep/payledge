import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

/**
 * Deletes photos older than 7 days and keeps the values of their receipts. Stops after `rounds`, and the next run goes
 * on from there. Returns how many photos were deleted. Needs the admin client.
 */
export async function deleteOldPhotos(admin: SupabaseClient<Database>, atOnce = 500, rounds = 10) {
  let deleted = 0;
  let problem: string | undefined;
  for (let round = 0; round < rounds; round++) {
    const old = await admin.rpc("old_photos", { at_most: atOnce });
    if (old.error) problem = `Could not find old photos: ${old.error.code}`;
    if (!old.data?.length) break;
    const { data, error } = await admin.storage.from("receipts").remove(old.data);
    // The same photos would come back in each round.
    if (!data?.length) {
      problem = `Could not delete old photos: ${error?.message ?? "they are still there"}`;
      break;
    }
    deleted += data.length;
  }
  // Also after a problem, for the photos that did go.
  const { error } = await admin.rpc("forget_deleted_photos");
  if (error) throw new Error(`Could not update receipts without a photo: ${error.code}`);
  if (problem) throw new Error(problem);
  return deleted;
}
