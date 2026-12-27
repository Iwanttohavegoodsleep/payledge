import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { readMember } from "@/lib/auth/read-member";
import { clientWith } from "@/lib/supabase/server";

/** Reads a member from a made-up database that answers with `answer`. */
async function readFrom(t: TestContext, answer: RequestListener) {
  const server = createServer(answer).listen(0, "127.0.0.1");
  await new Promise((ready) => server.once("listening", ready));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "made-up-key";
  return readMember(clientWith({ getAll: () => [], set: () => assert.fail() }), "made-up-id");
}

// An error, and not "no store": that would send an owner to make their store again.
test("a database that never answers gives an error within 10 seconds", { timeout: 10_000 }, async (t) => {
  await assert.rejects(readFrom(t, () => {}), /Could not read the member/);
});

test("a database that says to come back later gives an error at once", { timeout: 3_000 }, async (t) => {
  const busy: RequestListener = (_, response) => {
    response.writeHead(503, { "Retry-After": "10", "Content-Type": "application/json" });
    response.end('{"code":"PGRST002","message":"made up"}');
  };
  await assert.rejects(readFrom(t, busy), /Could not read the member: PGRST002/);
});
