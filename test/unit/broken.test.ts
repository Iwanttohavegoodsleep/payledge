import assert from "node:assert/strict";
import { test } from "node:test";

test("broken on purpose, but only on Windows and macOS", () => {
  assert.equal(process.platform, "linux");
});
