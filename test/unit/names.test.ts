import assert from "node:assert/strict";
import { test } from "node:test";
import { nameProblem } from "@/lib/names";

test("a name has something to see and at most 80 characters", () => {
  for (const blank of ["", "   ", "\n\t", "\u00a0", "\u200b", "\u200b \u00ad"]) {
    assert.equal(nameProblem(blank, "your name"), "Type your name.");
  }
  for (const good of ["A", "  Aling Nena's  ", "ñ".repeat(80), "🧾".repeat(80), ` ${"x".repeat(80)} `, "店"]) {
    assert.equal(nameProblem(good, "your name"), null);
  }
  for (const long of ["x".repeat(81), "🧾".repeat(81)]) assert.match(nameProblem(long, "your name")!, /at most 80/);
});
