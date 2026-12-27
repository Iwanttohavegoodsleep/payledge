import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { admin, makePerson, makeStore, makeTwoStores, visitor } from "./helpers/stores";

type Client = ReturnType<typeof visitor>;
const DENIED = "42501";

let a: Awaited<ReturnType<typeof makeStore>>;
let b: typeof a;
before(async () => {
  ({ a, b } = await makeTwoStores());
});

/** The ids of every store and member this person can read. */
async function reads(client: Client) {
  const stores = await client.from("stores").select("id");
  const members = await client.from("store_members").select("user_id");
  assert.equal(stores.error, null);
  assert.equal(members.error, null);
  return { stores: stores.data!.map((row) => row.id), members: members.data!.map((row) => row.user_id).sort() };
}

test("an owner reads their own store and its members, and nothing of another store", async () => {
  assert.deepEqual(await reads(a.owner.client), { stores: [a.id], members: [a.owner.id, a.cashier.id].sort() });
  assert.deepEqual(await reads(b.owner.client), { stores: [b.id], members: [b.owner.id, b.cashier.id].sort() });
});

test("a cashier reads their own store and only their own row", async () => {
  assert.deepEqual(await reads(a.cashier.client), { stores: [a.id], members: [a.cashier.id] });
});

test("someone without a store reads nothing", async () => {
  assert.deepEqual(await reads((await makePerson()).client), { stores: [], members: [] });
});

test("a visitor can't read the tables or make a store", async () => {
  assert.equal((await visitor().from("stores").select()).error?.code, DENIED);
  assert.equal((await visitor().from("store_members").select()).error?.code, DENIED);
  const made = await visitor().rpc("create_store", { store_name: "Store", owner_name: "Nobody" });
  assert.equal(made.error?.code, DENIED);
});

test("nobody can write to the tables from the browser", async () => {
  const stranger = await makePerson();
  for (const { id, client } of [a.owner, a.cashier, stranger]) {
    const row = { user_id: id, store_id: b.id, role: "owner" as const, display_name: "Me" };
    const tries = [
      client.from("store_members").update({ role: "owner" }).eq("user_id", id),
      client.from("store_members").update({ store_id: b.id }).eq("user_id", id),
      client.from("store_members").update({ active: true }).eq("user_id", id),
      client.from("store_members").insert(row),
      client.from("store_members").upsert(row),
      client.from("store_members").delete().eq("user_id", id),
      client.from("stores").insert({ name: "Mine" }),
      client.from("stores").update({ name: "Mine" }).eq("id", a.id),
      client.from("stores").delete().eq("id", b.id),
    ];
    for (const { error } of await Promise.all(tries)) assert.equal(error?.code, DENIED);
  }
  const { data } = await admin.from("store_members").select("store_id, role").eq("user_id", a.cashier.id).single();
  assert.deepEqual(data, { store_id: a.id, role: "cashier" });
});

test("a role in the user's own metadata changes nothing", async () => {
  const { id, cashier } = await makeStore();
  const changed = await cashier.client.auth.updateUser({ data: { role: "owner", store_id: b.id } });
  assert.equal(changed.error, null);
  assert.equal((await cashier.client.auth.refreshSession()).error, null);
  assert.deepEqual(await reads(cashier.client), { stores: [id], members: [cashier.id] });
});

test("an inactive member reads nothing at once, with the session they already had", async () => {
  const { id, owner, cashier } = await makeStore();
  for (const person of [cashier, owner]) {
    assert.deepEqual((await reads(person.client)).stores, [id]);
    const { error } = await admin.from("store_members").update({ active: false }).eq("user_id", person.id);
    assert.equal(error, null);
    assert.deepEqual(await reads(person.client), { stores: [], members: [] });
    const again = await person.client.rpc("create_store", { store_name: "New", owner_name: "Me" });
    assert.equal(again.error?.code, "23505");
  }
});

test("an owner or cashier can't make a second store", async () => {
  for (const person of [a.owner, a.cashier]) {
    const name = randomUUID();
    const { error } = await person.client.rpc("create_store", { store_name: name, owner_name: "Me" });
    assert.equal(error?.message, "You already belong to a store");
    assert.deepEqual((await admin.from("stores").select().eq("name", name)).data, []);
  }
});

test("ten requests at once make one store, and leave no store without an owner", async () => {
  const { id, client } = await makePerson();
  const name = randomUUID();
  const results = await Promise.all(
    Array.from({ length: 10 }, () => client.rpc("create_store", { store_name: name, owner_name: "Me" })),
  );
  assert.equal(results.filter(({ error }) => !error).length, 1);
  assert.equal(results.filter(({ error }) => error?.code === "23505").length, 9);
  const { data } = await admin.from("stores").select("id, timezone, store_members (user_id, role, active)").eq("name", name);
  assert.equal(data?.length, 1);
  assert.equal(data[0].timezone, "Asia/Manila");
  assert.deepEqual(data[0].store_members, [{ user_id: id, role: "owner", active: true }]);
});

test("names must have 1 to 80 characters, without the spaces around them", async () => {
  const { client } = await makePerson();
  const create = (store_name: string, owner_name: string) => client.rpc("create_store", { store_name, owner_name });
  for (const [store, owner] of [["", "Me"], ["   ", "Me"], ["x".repeat(81), "Me"], ["Store", ""], ["Store", " "], ["\n\t", "Me"], ["\u00a0", "Me"], ["Store", "\n\t"], ["Store", "\u00a0"], ["Store", "x".repeat(81)]]) {
    assert.equal((await create(store, owner)).error?.code, "23514");
  }
  assert.equal((await create(`  ${"ñ".repeat(80)}  `, " Me ")).error, null);
  assert.deepEqual((await client.from("stores").select("name")).data, [{ name: "ñ".repeat(80) }]);
  assert.deepEqual((await client.from("store_members").select("display_name")).data, [{ display_name: "Me" }]);
});

/** What the private helpers answer for this person, as "store|owner". The browser can't call them, so ask Postgres. */
function helpers(id: string) {
  const query = `set role authenticated; set request.jwt.claims = '{"sub":"${id}"}'; select private.my_store(), private.is_owner()`;
  const command = ["exec", "supabase_db_payledge", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1", "-c", query];
  const result = spawnSync("docker", command, { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

test("each private helper gives nothing to an inactive member", async () => {
  const { id, owner, cashier } = await makeStore();
  assert.equal(helpers(owner.id), `${id}|t`);
  assert.equal(helpers(cashier.id), `${id}|f`);
  const { error } = await admin.from("store_members").update({ active: false }).eq("store_id", id);
  assert.equal(error, null);
  assert.equal(helpers(owner.id), "|f");
  assert.equal(helpers(cashier.id), "|f");
});

test("the private helpers can't be called from the browser", async () => {
  for (const name of ["my_store", "is_owner"]) {
    const { error } = await a.owner.client.rpc(name as never);
    assert.equal(error?.code, "PGRST202");
  }
});
