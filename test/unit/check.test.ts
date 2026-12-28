import assert from "node:assert/strict";
import { test } from "node:test";
import { paidWith, readCheck } from "@/lib/check";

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
