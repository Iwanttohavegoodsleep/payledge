import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { demoPath, demoReading } from "@/lib/demo";
import { startDemo } from "@/lib/demo-store";
import { sql } from "./helpers/sql";
import { admin, makeStore, visitor } from "./helpers/stores";

async function openDemo() {
  const login = await startDemo(admin, 1_000_000);
  assert.ok(login !== "busy");
  const client = visitor();
  const { data, error } = await client.auth.signInWithPassword(login);
  assert.equal(error, null);
  const store = await client.from("stores").select().single();
  assert.equal(store.error, null);
  return { client, id: data.user!.id, store: store.data! };
}
const scan = (member: string, id = randomUUID()) =>
  admin.rpc("scan_demo_receipt", {
    payment_id: id, member_id: member, photo_path: demoPath(id, "groceries"), new_reading: demoReading("groceries"),
  });

test("each visitor gets their own filled store, and sees nothing of another", async () => {
  const [a, b] = await Promise.all([openDemo(), openDemo()]);
  assert.notEqual(a.store.id, b.store.id);
  assert.equal(a.store.demo, true);
  for (const { client, store } of [a, b]) {
    const { data } = await client.from("payments").select("store_id, status");
    assert.equal(data?.length, 11);
    assert.ok(data.every((payment) => payment.store_id === store.id));
    assert.equal((await client.from("store_members").select()).data?.length, 3);
  }
});

test("a used receipt is found, in the demo as in a real store", async () => {
  const { client, id } = await openDemo();
  const payment = randomUUID();
  assert.equal((await scan(id, payment)).error, null);
  assert.equal((await client.rpc("first_use", { payment_id: payment }).single()).data?.used_by, "Ana");
  const saved = await client.rpc("confirm_payment", {
    payment_id: payment, new_provider: "gcash", new_provider_name: "", new_amount: 125000, new_reference: "7003 552 908 114",
  });
  assert.equal(saved.data, "duplicate");
});

test("starting a demo for someone with a store adds nothing", async () => {
  const { client, id } = await openDemo();
  const again = await admin.rpc("start_demo", {
    store_name: "Second", people: [{ id, role: "owner", name: "Bea" }], receipts: [],
  });
  assert.equal(again.error?.code, "23505");
  assert.equal((await admin.from("stores").select("id").eq("name", "Second")).data?.length, 0);
  assert.equal((await client.from("payments").select("id")).data?.length, 11);
});

test("visitors can't call the demo functions, change the password or mark a store as a demo", async () => {
  const { client, id, store } = await openDemo();
  const receipt = { payment_id: randomUUID(), member_id: id, photo_path: "demo/x/new.jpg", new_reading: demoReading("new") };
  assert.equal((await client.rpc("scan_demo_receipt", receipt)).error?.code, "42501");
  assert.equal((await client.rpc("start_demo", { store_name: "x", people: [], receipts: [] })).error?.code, "42501");
  assert.equal((await client.rpc("clear_old_demos")).error?.code, "42501");
  assert.ok((await client.auth.updateUser({ password: "correct-horse-2" })).error);
  assert.equal((await client.from("stores").update({ demo: false }).eq("id", store.id)).error?.code, "42501");
});

test("a made-up receipt can't be put in a real store", async () => {
  const { owner } = await makeStore();
  assert.equal((await scan(owner.id)).error?.code, "42501");
});

test("a demo store holds at most 200 receipts, also when many are scanned at once", async () => {
  const { id, store } = await openDemo();
  assert.equal(
    sql(`insert into public.payments (id, store_id, created_by) select gen_random_uuid(), '${store.id}', '${id}' from generate_series(1, 184)`),
    "",
  );
  const codes = (await Promise.all(Array.from({ length: 10 }, () => scan(id)))).map(({ error }) => error?.code);
  assert.equal(codes.filter((code) => code === undefined).length, 5);
  assert.equal(codes.filter((code) => code === "54000").length, 5);
});

test("a demo is deleted after a day with its logins, and other stores stay", async () => {
  const [old, fresh, real] = await Promise.all([openDemo(), openDemo(), makeStore()]);
  const people = (await old.client.from("store_members").select("user_id")).data!.map(({ user_id }) => user_id);
  assert.equal(people.length, 3);
  // A real store must stay, also when it is older.
  const age = (table: string, ids: string[]) =>
    sql(`update ${table} set created_at = now() - interval '25 hours' where id in (${ids.map((id) => `'${id}'`).join()})`);
  assert.equal(age("public.stores", [old.store.id, real.id]), "");
  assert.equal(age("auth.users", [...people, real.owner.id]), "");
  assert.equal((await admin.rpc("clear_old_demos")).error, null);

  const left = await admin.from("stores").select("id").in("id", [old.store.id, fresh.store.id, real.id]);
  assert.deepEqual(left.data?.map(({ id }) => id).sort(), [fresh.store.id, real.id].sort());
  for (const id of people) assert.equal((await admin.auth.admin.getUserById(id)).error?.code, "user_not_found");
  assert.equal((await admin.auth.admin.getUserById(real.owner.id)).error, null);
});

test("too many starts in an hour are refused, and make nothing", async () => {
  await openDemo();
  assert.equal(await startDemo(admin, 1), "busy");
});

test("when the store can't be made, no login is left behind", async () => {
  const made: string[] = [];
  const broken = new Proxy(admin, {
    get(target, name) {
      if (name === "rpc") {
        return (fn: "clear_old_demos", args: never) =>
          (fn as string) === "start_demo" ? Promise.resolve({ error: { code: "XX000" } }) : target.rpc(fn, args);
      }
      if (name !== "auth") return Reflect.get(target, name);
      return {
        admin: {
          createUser: async (user: { email: string }) => {
            const created = await target.auth.admin.createUser(user);
            made.push(created.data.user!.id);
            return created;
          },
          deleteUser: (id: string) => target.auth.admin.deleteUser(id),
        },
      };
    },
  });
  await assert.rejects(startDemo(broken, 1_000_000), /XX000/);
  assert.equal(made.length, 3);
  for (const id of made) assert.equal((await admin.auth.admin.getUserById(id)).error?.code, "user_not_found");
});
