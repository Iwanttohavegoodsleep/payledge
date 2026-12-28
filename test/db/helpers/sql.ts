import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

/** Changes payments as Postgres itself, because no client may. Gives the error, or "" when it worked. */
export function sql(query: string) {
  const command = ["exec", "supabase_db_payledge", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query];
  const result = spawnSync("docker", command, { encoding: "utf8" });
  return result.status === 0 ? "" : result.stderr || "psql failed";
}

export const remove = (id: string, by: string) =>
  assert.equal(sql(`update public.payments set status = 'removed', removed_at = now(), removed_by = '${by}' where id = '${id}'`), "");
