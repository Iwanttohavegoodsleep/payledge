import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import type { Database, Json } from "@/lib/database.types";
import { photoPath } from "@/lib/receipts";
import { remove } from "./helpers/sql";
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

test("50 saves of the same reference at once give one saved entry, 49 duplicates and no failed request", async () => {
  const new_reference = newReference();
  const ids = await Promise.all(Array.from({ length: 50 }, (_, i) => draft(a, i % 2 ? a.cashier : a.owner)));
  const results = await Promise.all(ids.map((id, i) => confirm(i % 2 ? a.cashier : a.owner, id, { new_reference })));
  assert.deepEqual(results.map(({ error }) => error).filter(Boolean), []);
  const first = ids[results.findIndex(({ data }) => data === "saved")];
  assert.equal((await rowOf(first)).status, "saved");
  assert.equal(results.filter(({ data }) => data === "duplicate").length, 49);
  for (const id of ids.filter((id) => id !== first)) {
    const { status, duplicate_of } = await rowOf(id);
    assert.deepEqual([status, duplicate_of], ["duplicate", first]);
  }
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
  assert.equal((await confirm(a.cashier, await draft(a, a.owner))).error?.code, "42501");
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

async function firstUse({ client }: Pick<Person, "client">, payment_id: string) {
  const { data, error } = await client.rpc("first_use", { payment_id });
  assert.equal(error, null);
  return data;
}

test("a draft shows the time and name of the first use in its own store, and nothing of another store", async () => {
  const store = await makeStore();
  const { owner, cashier } = store;
  const reference = newReference();
  const read = (reference_number: string | null, provider: string | null = "gcash") =>
    draft(store, cashier, { provider, reference_number });
  const again = await read(reference);
  assert.deepEqual(await firstUse(cashier, again), []);

  const first = await draft(store, owner);
  assert.equal((await confirm(owner, first, { new_reference: reference })).data, "saved");
  const found = [{ used_at: (await rowOf(first)).captured_at, used_by: "Owner" }];
  // The cashier can't read this payment of the owner.
  assert.deepEqual((await cashier.client.from("payments").select("id").eq("id", first)).data, []);
  for (const written of [reference, reference.toLowerCase(), ` ${reference.replaceAll("-", " ")} `]) {
    assert.deepEqual(await firstUse(cashier, await read(written)), found);
  }
  assert.deepEqual(await firstUse(owner, again), found);
  for (const id of [
    await read(reference, "maya"), await read(reference, null), await read(newReference()), await read(" - "), await read(null),
    await draft(store, cashier), first, randomUUID(),
  ]) assert.deepEqual(await firstUse(cashier, id), []);

  // Only for a payment that the person may read.
  assert.deepEqual(await firstUse(cashier, await draft(store, owner, { provider: "gcash", reference_number: reference })), []);
  for (const person of [b.owner, b.cashier, await makePerson()]) assert.deepEqual(await firstUse(person, again), []);
  for (const client of [visitor(), admin]) {
    assert.equal((await client.rpc("first_use", { payment_id: again })).error?.code, "42501");
  }
  const elsewhere = await draft(b, b.cashier, { provider: "gcash", reference_number: reference });
  assert.deepEqual(await firstUse(b.cashier, elsewhere), []);
  assert.equal((await confirm(b.cashier, elsewhere, { new_reference: reference })).data, "saved");

  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", cashier.id)).error, null);
  assert.deepEqual(await firstUse(cashier, again), []);
});

test("a duplicate keeps the time and name of the one it repeats, also when that one is removed and another is saved", async () => {
  const store = await makeStore();
  const { owner, cashier } = store;
  const new_reference = newReference();
  const first = await draft(store, cashier);
  assert.equal((await confirm(cashier, first, { new_reference })).data, "saved");
  // Someone who left the store is still the one who saved it.
  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", cashier.id)).error, null);
  const again = await draft(store, owner, { provider: "gcash", reference_number: new_reference });
  const found = [{ used_at: (await rowOf(first)).captured_at, used_by: "Cashier" }];
  assert.deepEqual(await firstUse(owner, again), found);
  assert.equal((await confirm(owner, again, { new_reference })).data, "duplicate");
  assert.deepEqual(await firstUse(owner, again), found);

  remove(first, owner.id);
  const next = await draft(store, owner, { provider: "gcash", reference_number: new_reference });
  assert.deepEqual(await firstUse(owner, next), []);
  assert.equal((await confirm(owner, next, { new_reference })).data, "saved");
  assert.deepEqual(await firstUse(owner, again), found);
});

test("only the person who made a draft can discard it, and the row stays", async () => {
  const discard = ({ client }: Pick<Person, "client">, payment_id: string) => client.rpc("discard_draft", { payment_id });
  const id = await draft(a, a.cashier, { amount_centavos: 48000 });
  const before = await rowOf(id);
  for (const person of [a.owner, b.owner, b.cashier, await makePerson(), { client: visitor() }, { client: admin }]) {
    assert.equal((await discard(person, id)).error?.code, "42501");
  }
  assert.equal((await discard(a.cashier, randomUUID())).error?.code, "42501");
  assert.deepEqual(await rowOf(id), before);

  assert.equal((await discard(a.cashier, id)).data, "removed");
  const after = await rowOf(id);
  assert.deepEqual(after, { ...before, status: "removed", removed_by: a.cashier.id, removed_at: after.removed_at });
  assert.ok(after.removed_at);
  // Neither a second try nor saving changes it.
  assert.equal((await discard(a.cashier, id)).data, "removed");
  assert.equal((await confirm(a.cashier, id)).data, "removed");
  assert.deepEqual(await rowOf(id), after);

  // What was saved can't be discarded.
  const saved = await draft(a, a.cashier);
  await confirm(a.cashier, saved);
  assert.equal((await discard(a.cashier, saved)).data, "saved");
  assert.equal((await rowOf(saved)).status, "saved");

  const gone = await makeStore();
  const left = await draft(gone, gone.cashier);
  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", gone.cashier.id)).error, null);
  assert.equal((await discard(gone.cashier, left)).error?.code, "42501");
});

test("saving and discarding at the same moment give one result", async () => {
  for (let i = 0; i < 10; i++) {
    const id = await draft(a, a.cashier);
    const [saved, discarded] = await Promise.all([confirm(a.cashier, id), a.cashier.client.rpc("discard_draft", { payment_id: id })]);
    const { status } = await rowOf(id);
    assert.deepEqual([saved.data, discarded.data], [status, status]);
  }
});
