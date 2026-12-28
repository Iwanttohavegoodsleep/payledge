import assert from "node:assert/strict";
import { test } from "node:test";
import type { ReceiptExtraction } from "@/lib/extract";
import { readingMessage, typedByHand } from "@/lib/reading";

const good: ReceiptExtraction = {
  is_receipt: true, amount_centavos: 48000, reference_number: "9018", provider: "gcash", provider_name: "GCash", paid_at: null,
  unreadable_reasons: [],
};
const heading = (change: Partial<ReceiptExtraction>) => readingMessage({ ...good, ...change }).heading;

test("each failure has its own message, and only a reading that could still work is offered again", () => {
  for (const [problem, text, again] of [
    ["timeout", "Reading took too long", true],
    ["rate_limited", "Too many receipts at once", true],
    ["daily_limit", "No more readings today", undefined],
    ["bad_json", "This receipt was not read", true],
    [undefined, "This receipt was not read", true],
    [["timeout", "x"], "This receipt was not read", true],
    ["<script>", "This receipt was not read", true],
  ] as const) {
    const message = readingMessage(undefined, problem);
    assert.deepEqual([message.heading, message.again, message.ready], [text, again, undefined]);
  }
});

test("a reading says what is missing, whatever the address says", () => {
  assert.equal(readingMessage(good, "timeout").heading, "Same as the photo?");
  assert.equal(heading({ amount_centavos: null }), "We couldn't read the amount");
  assert.equal(heading({ reference_number: null, provider: null }), "We couldn't read the reference number");
  assert.equal(heading({ amount_centavos: null, reference_number: null }), "We couldn't read the amount and the reference number");
  assert.equal(heading({ provider: null }), "What was it paid with?");
  assert.equal(heading({ provider: "bank", provider_name: null }), "What was it paid with?");
  assert.equal(heading({ provider_name: null }), "Same as the photo?");
  assert.equal(heading({ is_receipt: false, amount_centavos: null, reference_number: null }), "Is this a receipt?");
});

test("an entry is typed by hand when the AI gave no amount or no reference number", () => {
  assert.ok(typedByHand(undefined));
  assert.ok(typedByHand({ ...good, amount_centavos: null }));
  assert.ok(typedByHand({ ...good, reference_number: null }));
  assert.ok(!typedByHand({ ...good, provider: null }));
});
