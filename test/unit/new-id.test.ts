import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { newId } from "@/lib/new-id";

test("an id is valid, also without crypto.randomUUID", () => {
  assert.ok(z.uuidv4().safeParse(newId()).success);
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  try {
    const ids = Array.from({ length: 200 }, newId);
    for (const id of ids) assert.ok(z.uuidv4().safeParse(id).success, id);
    assert.equal(new Set(ids).size, 200);
  } finally {
    delete (crypto as { randomUUID?: unknown }).randomUUID;
  }
});
