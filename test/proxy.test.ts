import assert from "node:assert/strict";
import { test } from "node:test";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { supabaseEnv } from "@/lib/supabase/env";

const cookie = `sb-${new URL(supabaseEnv().url).hostname.split(".")[0]}-auth-token`;
const pack = (value: unknown) => "base64-" + Buffer.from(JSON.stringify(value)).toString("base64url");
const open = (cookies: Record<string, string>) =>
  proxy(
    new NextRequest("http://localhost:3000/", {
      headers: { cookie: Object.entries(cookies).map(([name, value]) => `${name}=${value}`).join("; ") },
    }),
  );

test("a signed-out visitor gets no cookies", async () => {
  assert.deepEqual((await open({})).headers.getSetCookie(), []);
});

test("a response that clears several cookies is never cached", async () => {
  const flow = `${cookie}-flow-flow12345678-code-verifier`;
  const response = await open({
    [cookie]: pack({ access_token: "a.b.c", refresh_token: "wrong", expires_at: 1 }),
    [`${cookie}-flows-code-verifier`]: pack(["flow12345678"]),
    [flow]: pack("verifier"),
  });
  const cleared = response.headers.getSetCookie().map((line) => line.split("=")[0]);
  assert.ok(cleared.includes(cookie));
  assert.ok(cleared.includes(flow));
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);
});

for (const [name, token] of [
  ["a number", 123],
  ["a token without a header", "bnVsbA.eyJleHAiOjk5OTk5OTk5OTl9.YQ"],
] as const) {
  test(`a damaged session (${name}) is removed instead of breaking the page`, async () => {
    const response = await open({ [cookie]: pack({ access_token: token, refresh_token: "x", expires_at: 9999999999 }) });
    assert.match(response.headers.getSetCookie().join(), new RegExp(`${cookie}=;.*Max-Age=0`));
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  });
}
