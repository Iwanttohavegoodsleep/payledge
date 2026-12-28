import assert from "node:assert/strict";
import { test } from "node:test";
import { sameUse } from "@/lib/check";
import { when } from "@/lib/when";

test("a time is told on the store's clock, with the day only when it is not today", () => {
  const now = new Date("2026-12-28T15:30:00Z"); // 11:30 PM in Manila
  for (const [time, zone, text] of [
    ["2026-12-28T06:14:00Z", "Asia/Manila", "at 2:14 PM"],
    ["2026-12-27T16:00:00Z", "Asia/Manila", "at 12:00 AM"],
    ["2026-12-27T15:59:00Z", "Asia/Manila", "on Dec 27 at 11:59 PM"],
    ["2025-12-28T06:14:00Z", "Asia/Manila", "on Dec 28, 2025 at 2:14 PM"],
    // Already the next day there.
    ["2026-12-28T06:14:00Z", "Pacific/Kiritimati", "on Dec 28 at 8:14 PM"],
  ]) assert.equal(when(new Date(time), zone, now), text);
});

test("two uses are the same when only spaces, dashes or capitals differ", () => {
  const first = { provider: "gcash", reference: "AB12 34" };
  for (const reference of ["AB12 34", "ab-1234", " AB1234 "]) assert.ok(sameUse(first, { provider: "gcash", reference }));
  assert.ok(!sameUse(first, { provider: "gcash", reference: "AB1235" }));
  // Without a letter or number there is nothing to compare.
  assert.ok(!sameUse({ provider: "gcash", reference: "-" }, { provider: "gcash", reference: " " }));
  assert.ok(!sameUse(first, { provider: "maya", reference: "AB1234" }));
});
