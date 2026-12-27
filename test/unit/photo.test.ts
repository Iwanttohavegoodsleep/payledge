import assert from "node:assert/strict";
import { test } from "node:test";
import { fit } from "@/lib/photo";

test("a photo fits in 1600 px, keeps its shape and is never made bigger", () => {
  for (const [from, to] of [
    [[4000, 3000], [1600, 1200]],
    [[3000, 4000], [1200, 1600]],
    [[1080, 2400], [720, 1600]],
    [[1601, 1601], [1600, 1600]],
    [[1600, 900], [1600, 900]],
    [[300, 600], [300, 600]],
    [[1, 1], [1, 1]],
    [[1, 20000], [1, 1600]],
  ]) {
    assert.deepEqual(fit(from[0], from[1]), to);
  }
});
