import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { save } from "@/scripts/db";

test("a file is replaced only by complete output", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "payledge-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, "out");
  writeFileSync(file, "old");

  assert.throws(() => save('node -e "console.log(1); process.exit(1)"', file, []));
  assert.equal(readFileSync(file, "utf8"), "old");
  assert.throws(() => save('node -e "console.log(1)"', file, ["KEY="]), /KEY=/);
  assert.equal(readFileSync(file, "utf8"), "old");
  save('node -p "\'KEY=1\'"', file, ["KEY="]);
  assert.equal(readFileSync(file, "utf8").trim(), "KEY=1");
});
