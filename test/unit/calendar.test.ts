import assert from "node:assert/strict";
import { test } from "node:test";
import { monthOf, shiftMonth, weeksOf } from "@/lib/calendar";

test("months move across years", () => {
  assert.equal(monthOf("2026-12-30"), "2026-12");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2027-01", -1), "2026-12");
  assert.equal(shiftMonth("2026-03", -14), "2025-01");
});

test("a month has every day once, under its weekday", () => {
  for (const [month, days, weeks, firstWeekday] of [
    ["2026-02", 28, 4, 0], // starts on Sunday and fills four weeks
    ["2028-02", 29, 5, 2],
    ["2026-08", 31, 6, 6],
    ["2026-12", 31, 5, 2],
  ] as const) {
    const grid = weeksOf(month);
    assert.equal(grid.length, weeks, month);
    assert.ok(grid.every((week) => week.length === 7));
    assert.equal(grid[0].indexOf(`${month}-01`), firstWeekday, month);
    const all = grid.flat().filter((day) => day !== null);
    assert.deepEqual(all, Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`));
  }
});
