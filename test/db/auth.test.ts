import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabaseEnv } from "@/lib/supabase/env";

const { url, key } = supabaseEnv();
const visitor = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function makeLogin() {
  const login = { email: `${randomUUID()}@example.com`, password: randomUUID() };
  const { error } = await createAdminClient().auth.admin.createUser({ ...login, email_confirm: true });
  assert.equal(error, null);
  return login;
}

test("sign-up answers the same for an address that already has an account", async () => {
  const { email } = await makeLogin();
  const known = await visitor().auth.signUp({ email, password: randomUUID() });
  const unknown = await visitor().auth.signUp({ email: `${randomUUID()}@example.com`, password: randomUUID() });
  assert.equal(known.error, null);
  assert.equal(unknown.error, null);
  assert.equal(known.data.session, null);
  assert.equal(unknown.data.session, null);
});

test("a signed-in person can't change the password without the current one", async () => {
  const login = await makeLogin();
  const browser = visitor();
  assert.equal((await browser.auth.signInWithPassword(login)).error, null);
  assert.equal((await browser.auth.updateUser({ password: randomUUID() })).error?.code, "current_password_required");
  assert.equal((await visitor().auth.signInWithPassword(login)).error, null);
});
