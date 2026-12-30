import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { makeStore, makeTwoStores, visitor } from "./helpers/stores";
import { sql } from "./helpers/sql";

type Store = Awaited<ReturnType<typeof makeStore>>;
let a: Store;
let b: Store;

function add(store: Store, by: string, at: string, status: "draft" | "saved" | "duplicate" | "removed" = "saved") {
  const removed = status === "removed" ? `now(), '${by}'` : "null, null";
  const query = `insert into public.payments (id, store_id, created_by, provider, amount_centavos, reference_number, status, captured_at, removed_at, removed_by)
    values ('${randomUUID()}', '${store.id}', '${by}', 'gcash', 7000, '${randomUUID()}', '${status}', '${at}', ${removed})`;
  assert.equal(sql(query), "");
}

async function daysOf(person: Store["owner"], month: string) {
  const { data, error } = await person.client.rpc("days_with_receipts", { month });
  assert.equal(error, null);
  return data!.map(({ day, receipts }) => [day, receipts]);
}

before(async () => {
  ({ a, b } = await makeTwoStores());
  // The clock of a store is Manila's, unless it is changed.
  add(a, a.owner.id, "2026-01-31T23:59:59+08:00");
  add(a, a.owner.id, "2026-02-01T00:00:00+08:00");
  add(a, a.cashier.id, "2026-02-01T09:00:00+08:00", "duplicate");
  add(a, a.owner.id, "2026-02-28T23:59:59+08:00");
  add(a, a.owner.id, "2026-03-01T00:00:00+08:00");
  add(a, a.owner.id, "2026-02-10T12:00:00+08:00", "removed");
  add(a, a.cashier.id, "2026-02-11T12:00:00+08:00", "draft");
  add(b, b.owner.id, "2026-02-20T12:00:00+08:00");
});

test("an owner gets the days of the month on the store's clock, without drafts and removed receipts", async () => {
  assert.deepEqual(await daysOf(a.owner, "2026-02-01"), [["2026-02-01", 2], ["2026-02-28", 1]]);
  assert.deepEqual(await daysOf(a.owner, "2026-02-17"), [["2026-02-01", 2], ["2026-02-28", 1]]);
  assert.deepEqual(await daysOf(a.owner, "2026-04-01"), []);
});

test("a cashier gets only days with their own receipts, and another store sees nothing of them", async () => {
  assert.deepEqual(await daysOf(a.cashier, "2026-02-01"), [["2026-02-01", 1]]);
  assert.deepEqual(await daysOf(b.owner, "2026-02-01"), [["2026-02-20", 1]]);
  assert.deepEqual(await daysOf(b.cashier, "2026-02-01"), []);
});

test("a cashier who was turned off and a visitor get nothing", async () => {
  const store = await makeStore();
  add(store, store.cashier.id, "2026-02-05T12:00:00+08:00");
  assert.equal(sql(`update public.store_members set active = false where user_id = '${store.cashier.id}'`), "");
  assert.deepEqual(await daysOf(store.cashier, "2026-02-01"), []);
  assert.equal((await visitor().rpc("days_with_receipts", { month: "2026-02-01" })).error?.code, "42501");
});

test("another time zone moves a receipt to its own day", async () => {
  const store = await makeStore();
  assert.equal(sql(`update public.stores set timezone = 'America/New_York' where id = '${store.id}'`), "");
  add(store, store.owner.id, "2026-03-01T04:59:59Z");
  add(store, store.owner.id, "2026-03-01T05:00:00Z");
  assert.deepEqual(await daysOf(store.owner, "2026-02-01"), [["2026-02-28", 1]]);
  assert.deepEqual(await daysOf(store.owner, "2026-03-01"), [["2026-03-01", 1]]);
});
