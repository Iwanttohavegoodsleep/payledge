import assert from "node:assert/strict";
import { test } from "node:test";
import { draftNotice, paidWith, readCheck } from "@/lib/check";

const good = { amount: "₱1,250.50", reference: " 9018-4421 0093 ", provider: "gcash", name: "" };
const read = (values: Partial<Record<keyof typeof good, string>>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...good, ...values })) form.set(name, value);
  return readCheck(form);
};

test("a checked receipt gives its values", () => {
  assert.deepEqual(read({}), { amount: 125050, reference: "9018-4421 0093", provider: "gcash", name: null });
  assert.deepEqual(read({ provider: "bank", name: " BPI " }), { amount: 125050, reference: "9018-4421 0093", provider: "bank", name: "BPI" });
  // The field for the name is hidden for GCash, so an old name in it doesn't count.
  assert.equal((read({ provider: "maya", name: "BPI" }) as { name: null }).name, null);
});

test("each missing or wrong value is named", () => {
  for (const [values, field] of [
    [{ amount: "" }, "amount"], [{ amount: "0" }, "amount"], [{ amount: "-5" }, "amount"], [{ amount: "1.005" }, "amount"],
    [{ reference: "" }, "reference"], [{ reference: " - " }, "reference"], [{ reference: "1".repeat(121) }, "reference"],
    [{ provider: "" }, "provider"], [{ provider: "cash" }, "provider"], [{ provider: "toString" }, "provider"],
    [{ provider: "bank" }, "name"], [{ provider: "other", name: "  " }, "name"], [{ provider: "other", name: "x".repeat(81) }, "name"],
  ] as const) {
    const problem = read(values);
    assert.ok("error" in problem && problem.error, JSON.stringify(values));
    assert.equal(problem.field, field);
  }
  assert.ok("error" in readCheck(new FormData()));
});

test("the name of the app or bank is shown", () => {
  assert.equal(paidWith("gcash", null), "GCash");
  assert.equal(paidWith("bank", "BPI"), "BPI");
});

test("draftNotice gives a clear message for each AI outcome", () => {
  const complete = draftNotice(
    {
      is_receipt: true,
      amount_centavos: 48000,
      reference_number: "9018 4421 0093",
      provider: "gcash",
      provider_name: "GCash",
      unreadable_reasons: [],
    },
    null,
  );
  assert.equal(complete.heading, "Same as the photo?");
  assert.equal(complete.problem, false);
  assert.equal(complete.canRetry, false);

  const notReceipt = draftNotice(
    {
      is_receipt: false,
      amount_centavos: null,
      reference_number: null,
      provider: null,
      provider_name: null,
      unreadable_reasons: ["Not a receipt"],
    },
    null,
  );
  assert.equal(notReceipt.heading, "Is this a receipt?");
  assert.equal(notReceipt.problem, true);
  assert.equal(notReceipt.canRetry, false);

  const blurry = draftNotice(
    {
      is_receipt: true,
      amount_centavos: null,
      reference_number: null,
      provider: "gcash",
      provider_name: "GCash",
      unreadable_reasons: ["Photo is blurry"],
    },
    null,
  );
  assert.equal(blurry.heading, "The photo is hard to read");
  assert.match(blurry.body, /Photo is blurry/);
  assert.equal(blurry.problem, true);
  assert.equal(blurry.canRetry, false);

  const timeout = draftNotice(undefined, "timeout");
  assert.equal(timeout.heading, "Reading timed out");
  assert.equal(timeout.problem, true);
  assert.equal(timeout.canRetry, true);

  for (const code of ["rate_limited", "daily_limit"]) {
    const limited = draftNotice(undefined, code);
    assert.equal(limited.heading, "Reading limit reached");
    assert.equal(limited.problem, true);
    assert.equal(limited.canRetry, true);
  }

  const badJson = draftNotice(undefined, "bad_json");
  assert.equal(badJson.heading, "Couldn't read the photo");
  assert.equal(badJson.problem, true);
  assert.equal(badJson.canRetry, true);

  const plain = draftNotice(undefined, null);
  assert.equal(plain.heading, "Type what the photo shows");
  assert.equal(plain.problem, false);
  assert.equal(plain.canRetry, true);
});
