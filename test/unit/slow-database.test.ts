import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { clientWith } from "@/lib/supabase/server";

test("a database that never answers gives an error within 10 seconds", { timeout: 10_000 }, async (t) => {
  const server = createServer(() => {}).listen(0, "127.0.0.1");
  await new Promise((ready) => server.once("listening", ready));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "made-up-key";

  const { error } = await clientWith({ getAll: () => [], set: () => assert.fail() }).from("stores").select("id");
  assert.ok(error);
});
