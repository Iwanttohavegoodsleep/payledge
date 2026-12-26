import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const sql = (query: string) =>
  spawnSync(process.execPath, ["--import", "tsx", ".claude/skills/verify-payledge/scripts/verify.mts", "sql", query], {
    encoding: "utf8",
  });

test("verify sql reads, but can't change data or run commands", () => {
  assert.match(sql("select count(*) from auth.users").stdout, /count/);
  assert.match(sql("begin read write; create table public.x (n int); rollback;").stderr, /permission denied/);
  assert.match(sql("begin read write; delete from auth.users; rollback;").stderr, /permission denied/);
  assert.match(sql("\\! id").stderr, /syntax error/);
});
