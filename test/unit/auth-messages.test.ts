import assert from "node:assert/strict";
import { test } from "node:test";
import { authMessage, passwordProblem } from "@/lib/auth/messages";

test("a wrong password and an unconfirmed email have their own messages", () => {
  assert.match(authMessage("invalid_credentials"), /Wrong email or password/);
  assert.match(authMessage("email_not_confirmed"), /Confirm your email first/);
});

test("an unknown or missing code gets a general message, never the code", () => {
  for (const code of [undefined, "", "unexpected_failure"]) assert.match(authMessage(code), /^Something went wrong/);
});

test("a password has 8 characters to 72 bytes", () => {
  assert.match(passwordProblem("")!, /at least 8/);
  assert.match(passwordProblem("1234567")!, /at least 8/);
  assert.equal(passwordProblem("12345678"), null);
  assert.equal(passwordProblem("x".repeat(72)), null);
  assert.match(passwordProblem("x".repeat(73))!, /too long/);
  assert.match(passwordProblem("ñ".repeat(37))!, /too long/);
});
