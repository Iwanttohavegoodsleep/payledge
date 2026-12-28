import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { photoPath } from "@/lib/receipts";
import { admin, makePerson, makeStore, makeTwoStores, visitor } from "./helpers/stores";

type Store = Awaited<ReturnType<typeof makeStore>>;
type Person = Store["owner"];
const DENIED = "42501";

let a: Store;
let b: Store;
before(async () => {
  ({ a, b } = await makeTwoStores());
});

async function savePayment(store: Store, person: Person, reference = randomUUID().slice(0, 16)) {
  const id = randomUUID();
  assert.equal(
    (await admin.rpc("start_receipt", { payment_id: id, member_id: person.id, photo_path: photoPath(store.id, id) })).error,
    null,
  );
  const confirmed = await person.client.rpc("confirm_payment", {
    payment_id: id,
    new_provider: "gcash",
    new_provider_name: "",
    new_amount: 48000,
    new_reference: reference,
  });
  assert.equal(confirmed.error, null);
  return { id, reference, status: confirmed.data };
}

async function rowOf(id: string) {
  const { data, error } = await admin.from("payments").select().eq("id", id).single();
  assert.equal(error, null);
  return data!;
}

test("owner can tick and untick set_arrived, while cashiers and others are refused", async () => {
  const { id } = await savePayment(a, a.cashier);
  const inactiveStore = await makeStore();
  const inactivePayment = await savePayment(inactiveStore, inactiveStore.owner);
  assert.equal(
    (await admin.from("store_members").update({ active: false }).eq("user_id", inactiveStore.owner.id)).error,
    null,
  );

  for (const [client, paymentId] of [
    [a.cashier.client, id],
    [b.owner.client, id],
    [b.cashier.client, id],
    [(await makePerson()).client, id],
    [visitor(), id],
    [admin, id],
    [inactiveStore.owner.client, inactivePayment.id],
  ] as const) {
    assert.equal((await client.rpc("set_arrived", { payment_id: paymentId, arrived: true })).error?.code, DENIED);
  }
  assert.equal((await rowOf(id)).arrived_at, null);

  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: id, arrived: true })).error, null);
  const ticked = await rowOf(id);
  assert.ok(ticked.arrived_at);
  assert.equal(ticked.arrived_by, a.owner.id);

  // Idempotent when ticked twice.
  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: id, arrived: true })).error, null);
  assert.equal((await rowOf(id)).arrived_at, ticked.arrived_at);

  // Unticking clears arrived_at and arrived_by.
  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: id, arrived: false })).error, null);
  const unticked = await rowOf(id);
  assert.equal(unticked.arrived_at, null);
  assert.equal(unticked.arrived_by, null);
});

test("set_arrived refuses drafts and duplicates", async () => {
  const draftId = randomUUID();
  assert.equal(
    (await admin.rpc("start_receipt", { payment_id: draftId, member_id: a.cashier.id, photo_path: photoPath(a.id, draftId) })).error,
    null,
  );
  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: draftId, arrived: true })).error?.code, "23514");

  const first = await savePayment(a, a.cashier);
  const dup = await savePayment(a, a.cashier, first.reference);
  assert.equal(dup.status, "duplicate");
  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: dup.id, arrived: true })).error?.code, "23514");
});

test("owner remove_payment frees the reference number and refuses cashiers and others", async () => {
  const first = await savePayment(a, a.cashier);
  assert.equal((await a.owner.client.rpc("set_arrived", { payment_id: first.id, arrived: true })).error, null);

  for (const client of [a.cashier.client, b.owner.client, b.cashier.client, (await makePerson()).client, visitor(), admin]) {
    assert.equal((await client.rpc("remove_payment", { payment_id: first.id })).error?.code, DENIED);
  }
  assert.equal((await rowOf(first.id)).status, "saved");

  const removed = await a.owner.client.rpc("remove_payment", { payment_id: first.id });
  assert.equal(removed.error, null);
  assert.equal(removed.data, "removed");
  const row = await rowOf(first.id);
  assert.equal(row.status, "removed");
  assert.equal(row.arrived_at, null);
  assert.equal(row.arrived_by, null);
  assert.equal(row.removed_by, a.owner.id);
  assert.ok(row.removed_at);

  // The same reference number can now be saved again.
  const replacement = await savePayment(a, a.cashier, first.reference);
  assert.equal(replacement.status, "saved");
});
