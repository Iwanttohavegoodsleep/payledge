import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import type { Database, Json } from "@/lib/database.types";
import { photoPath } from "@/lib/receipts";
import { admin, makePerson, makeStore, makeTwoStores, visitor } from "./helpers/stores";

type Store = Awaited<ReturnType<typeof makeStore>>;
type Person = Store["owner"];
type Args = Database["public"]["Functions"]["confirm_payment"]["Args"];

let a: Store;
let b: Store;
before(async () => {
  ({ a, b } = await makeTwoStores());
});

/** A draft with what the AI read, if anything. */
async function draft(store: Store, person: Person, reading?: Json) {
  const id = randomUUID();
  const started = await admin.rpc("start_receipt", { payment_id: id, member_id: person.id, photo_path: photoPath(store.id, id) });
  assert.equal(started.error, null);
  if (reading) assert.equal((await admin.rpc("save_extraction", { payment_id: id, new_reading: reading, model: "test" })).error, null);
  return id;
}

const newReference = () => randomUUID().slice(0, 18);
const confirm = ({ client }: Pick<Person, "client">, id: string, values: Partial<Args> = {}) =>
  client.rpc("confirm_payment", {
    payment_id: id, new_provider: "gcash", new_provider_name: "", new_amount: 48000, new_reference: newReference(), ...values,
  });

async function rowOf(id: string) {
  const { data, error } = await admin.from("payments").select().eq("id", id).single();
  assert.equal(error, null);
  return data!;
}

test("the checked values are saved, and the AI's reading stays as it was", async () => {
  const reading = { amount_centavos: 48000, reference_number: "9018 4421 0093", paid_at: null };
  const id = await draft(a, a.cashier, reading);
  const reference = newReference();
  const { data, error } = await confirm(a.cashier, id, { new_amount: 48100, new_reference: ` ${reference} `, new_provider_name: "x" });
  assert.equal(error, null);
  assert.equal(data, "saved");
  const row = await rowOf(id);
  assert.deepEqual(
    [row.status, row.amount_centavos, row.reference_number, row.provider, row.provider_name, row.paid_at, row.duplicate_of],
    ["saved", 48100, reference, "gcash", null, null, null],
  );
  assert.deepEqual(row.ai_result, reading);
});

test("the same reference becomes a duplicate of the first, also with other spaces, dashes and small letters", async () => {
  const first = await draft(a, a.owner);
  assert.equal((await confirm(a.owner, first, { new_reference: "AB12-3456 78" })).data, "saved");
  for (const new_reference of ["AB12-3456 78", "ab12345678", " AB-12 34-56 78 "]) {
    const again = await draft(a, a.cashier);
    assert.equal((await confirm(a.cashier, again, { new_reference })).data, "duplicate");
    const row = await rowOf(again);
    assert.deepEqual([row.status, row.duplicate_of], ["duplicate", first]);
    // It keeps its own checked values, and stays a duplicate.
    assert.deepEqual([row.amount_centavos, row.reference_number], [48000, new_reference.trim()]);
    assert.equal((await confirm(a.cashier, again)).data, "duplicate");
    assert.deepEqual(await rowOf(again), row);
  }
  // Another provider, or another store, has its own numbers.
  assert.equal((await confirm(a.cashier, await draft(a, a.cashier), { new_reference: "AB12345678", new_provider: "maya" })).data, "saved");
  assert.equal((await confirm(b.cashier, await draft(b, b.cashier), { new_reference: "AB12345678" })).data, "saved");
});

test("ten people saving the same reference at once give one saved entry and nine duplicates", async () => {
  const new_reference = newReference();
  const ids = await Promise.all(Array.from({ length: 10 }, (_, i) => draft(a, i % 2 ? a.cashier : a.owner)));
  const results = await Promise.all(ids.map((id, i) => confirm(i % 2 ? a.cashier : a.owner, id, { new_reference })));
  assert.deepEqual(results.map(({ error }) => error).filter(Boolean), []);
  const first = ids[results.findIndex(({ data }) => data === "saved")];
  assert.equal(results.filter(({ data }) => data === "duplicate").length, 9);
  for (const id of ids) if (id !== first) assert.equal((await rowOf(id)).duplicate_of, first);
});

test("a double tap saves once, and later tries change nothing", async () => {
  const id = await draft(a, a.cashier);
  const new_reference = newReference();
  const taps = await Promise.all(Array.from({ length: 5 }, () => confirm(a.cashier, id, { new_reference })));
  assert.deepEqual(taps.map(({ data }) => data), Array(5).fill("saved"));
  const before = await rowOf(id);
  assert.equal((await confirm(a.cashier, id, { new_amount: 1 })).data, "saved");
  assert.deepEqual(await rowOf(id), before);
});

test("nobody can save the draft of someone else", async () => {
  const id = await draft(a, a.cashier);
  const before = await rowOf(id);
  const removed = await makeStore();
  const own = await draft(removed, removed.cashier);
  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", removed.cashier.id)).error, null);
  for (const [person, payment] of [
    [a.owner, id], [b.owner, id], [b.cashier, id], [await makePerson(), id], [{ client: visitor() }, id],
    [removed.cashier, own], [a.cashier, randomUUID()],
  ] as const) assert.equal((await confirm(person, payment)).error?.code, "42501");
  assert.deepEqual(await rowOf(id), before);
  assert.equal((await rowOf(own)).status, "draft");
  // Not even the server can save for someone.
  assert.equal((await confirm({ client: admin }, id)).error?.code, "42501");
});

test("missing or wrong values are refused, and the draft stays", async () => {
  const id = await draft(a, a.cashier);
  const before = await rowOf(id);
  for (const values of [
    { new_amount: null }, { new_amount: 0 }, { new_amount: -1 }, { new_amount: 10_000_000_001 },
    { new_reference: null }, { new_reference: "" }, { new_reference: " - " }, { new_reference: "1".repeat(121) },
    { new_provider: null }, { new_provider: "bank" }, { new_provider: "other", new_provider_name: "  " },
    { new_provider: "bank", new_provider_name: "x".repeat(81) },
    { new_provider: "bank", new_provider_name: "\t\r\n" }, { new_provider: "bank", new_provider_name: "\u00a0" }, { new_reference: "\n" },
  ]) assert.equal((await confirm(a.cashier, id, values as Partial<Args>)).error?.code, "23514", JSON.stringify(values));
  assert.deepEqual(await rowOf(id), before);
  assert.equal((await confirm(a.cashier, id, { new_provider: "bank", new_provider_name: "\n BPI\t", new_reference: "\tR-1 2\n" })).data, "saved");
  const { provider_name, reference_number } = await rowOf(id);
  assert.deepEqual([provider_name, reference_number], ["BPI", "R-1 2"]);
});

test("a receipt time without a time zone is the store's time", async () => {
  const store = await makeStore();
  assert.equal((await admin.from("stores").update({ timezone: "Asia/Tokyo" }).eq("id", store.id)).error, null);
  for (const [paid_at, utc] of [
    ["2026-12-27T14:35:00", "2026-12-27T05:35:00.000Z"],
    ["2026-12-27T14:35", "2026-12-27T05:35:00.000Z"],
    ["2026-12-27T14:35:00Z", "2026-12-27T14:35:00.000Z"],
    ["2026-12-27T14:35:00.5-05:00", "2026-12-27T19:35:00.500Z"],
  ]) {
    const id = await draft(store, store.cashier, { paid_at });
    assert.equal((await confirm(store.cashier, id)).error, null);
    assert.equal(new Date((await rowOf(id)).paid_at!).toISOString(), utc);
  }
});

test("a strange receipt time is left out, and does not stop the saving", async () => {
  for (const paid_at of ["", "not a date", "2026-02-30T14:35:00", 12345, true, {}, []]) {
    const id = await draft(a, a.cashier, { paid_at });
    assert.equal((await confirm(a.cashier, id)).data, "saved", JSON.stringify(paid_at));
    assert.equal((await rowOf(id)).paid_at, null);
  }
});

test("confirm_payment marks entries typed without a usable AI reading as typed_by_hand", async () => {
  const noReading = await draft(a, a.cashier);
  assert.equal((await confirm(a.cashier, noReading)).data, "saved");
  assert.equal((await rowOf(noReading)).typed_by_hand, true);

  const notReceipt = await draft(a, a.cashier, {
    is_receipt: false,
    amount_centavos: null,
    reference_number: null,
    provider: null,
    provider_name: null,
    paid_at: null,
    unreadable_reasons: ["Not a payment receipt"],
  });
  assert.equal((await confirm(a.cashier, notReceipt)).data, "saved");
  assert.equal((await rowOf(notReceipt)).typed_by_hand, true);

  const blurry = await draft(a, a.cashier, {
    is_receipt: true,
    amount_centavos: null,
    reference_number: null,
    provider: "gcash",
    provider_name: "GCash",
    paid_at: null,
    unreadable_reasons: ["Photo is blurry"],
  });
  assert.equal((await confirm(a.cashier, blurry)).data, "saved");
  assert.equal((await rowOf(blurry)).typed_by_hand, true);

  const good = await draft(a, a.cashier, {
    is_receipt: true,
    amount_centavos: 48000,
    reference_number: "9018 4421 0093",
    provider: "gcash",
    provider_name: "GCash",
    paid_at: null,
    unreadable_reasons: [],
  });
  assert.equal((await confirm(a.cashier, good)).data, "saved");
  assert.equal((await rowOf(good)).typed_by_hand, false);
});

test("discard_draft marks a draft removed, keeps the row, and refuses everyone else", async () => {
  const id = await draft(a, a.cashier);
  const removedStore = await makeStore();
  const inactiveOwn = await draft(removedStore, removedStore.cashier);
  assert.equal(
    (await admin.from("store_members").update({ active: false }).eq("user_id", removedStore.cashier.id)).error,
    null,
  );

  for (const [person, payment] of [
    [a.owner, id],
    [b.owner, id],
    [b.cashier, id],
    [await makePerson(), id],
    [{ client: visitor() }, id],
    [removedStore.cashier, inactiveOwn],
    [a.cashier, randomUUID()],
    [{ client: admin }, id],
  ] as const) {
    assert.equal((await person.client.rpc("discard_draft", { payment_id: payment })).error?.code, "42501");
  }
  assert.equal((await rowOf(id)).status, "draft");

  const first = await a.cashier.client.rpc("discard_draft", { payment_id: id });
  assert.equal(first.error, null);
  assert.equal(first.data, "removed");
  const after = await rowOf(id);
  assert.equal(after.status, "removed");
  assert.equal(after.removed_by, a.cashier.id);
  assert.ok(after.removed_at);

  // Idempotent on a second call.
  const second = await a.cashier.client.rpc("discard_draft", { payment_id: id });
  assert.equal(second.error, null);
  assert.equal(second.data, "removed");
  assert.deepEqual(await rowOf(id), after);

  // Does not change an already saved payment.
  const savedId = await draft(a, a.cashier);
  assert.equal((await confirm(a.cashier, savedId)).data, "saved");
  const kept = await a.cashier.client.rpc("discard_draft", { payment_id: savedId });
  assert.equal(kept.error, null);
  assert.equal(kept.data, "saved");
  assert.equal((await rowOf(savedId)).status, "saved");
});
