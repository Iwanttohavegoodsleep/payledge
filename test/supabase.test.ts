import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseEnv } from "@/lib/supabase/env";

const { url, key } = supabaseEnv();

test("the tests use the local copy", () => {
  assert.match(new URL(url).hostname, /^(localhost|127\.0\.0\.1)$/);
});

test("the server key can reach login and storage", async () => {
  const admin = createAdminClient();
  const users = await admin.auth.admin.listUsers();
  assert.equal(users.error, null);
  const buckets = await admin.storage.listBuckets();
  assert.equal(buckets.error, null);
});

test("the public key can't list users", async () => {
  const { error } = await createClient(url, key).auth.admin.listUsers();
  assert.ok(error);
});

test("the data API reads the database", async () => {
  const response = await fetch(`${url}/rest/v1/no_such_table`, { headers: { apikey: key } });
  // This code means: connected, and the database has no such table.
  assert.equal((await response.json()).code, "PGRST205");
});
