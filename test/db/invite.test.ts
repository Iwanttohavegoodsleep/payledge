import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { inviteCashier } from "@/lib/invite";
import { createAdminClient } from "@/lib/supabase/admin";
import { admin, makePerson, makeStore, makeTwoStores, visitor } from "./helpers/stores";

const newEmail = () => `${randomUUID()}@example.com`;

/** An address is free when a login can be made with it. */
async function assertFree(email: string) {
  assert.equal((await admin.auth.admin.createUser({ email })).error, null);
}

async function mailsTo(email: string) {
  const found = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
  return (await found.json()).messages.length;
}

test("an invited cashier is in the owner's store, and has not joined yet", async () => {
  const { id, owner, cashier } = await makeStore();
  const email = newEmail();
  assert.equal(await inviteCashier(admin, { storeId: id, name: " Ana ", email }), null);

  const { data } = await owner.client.rpc("list_cashiers");
  assert.deepEqual(data?.map(({ display_name, joined }) => [display_name, joined]), [["Ana", false], ["Cashier", true]]);
  assert.equal(data?.[0].email, email);
  const rows = await admin.from("store_members").select("user_id, role").eq("store_id", id);
  assert.deepEqual(rows.data?.filter(({ user_id }) => ![owner.id, cashier.id].includes(user_id)).map(({ role }) => role), ["cashier"]);
  assert.equal(await mailsTo(email), 1);
});

test("an email with an account is refused, and that person stays where they are", async () => {
  const { a, b } = await makeTwoStores();
  const loner = await makePerson();
  for (const id of [b.cashier.id, a.owner.id, loner.id]) {
    const { email } = (await admin.auth.admin.getUserById(id)).data.user!;
    const before = await admin.from("store_members").select().eq("user_id", id);
    assert.equal(await inviteCashier(admin, { storeId: a.id, name: "Ana", email: email!.toUpperCase() }), "email_exists");
    assert.deepEqual((await admin.from("store_members").select().eq("user_id", id)).data, before.data);
    assert.equal((await admin.auth.admin.getUserById(id)).data.user?.id, id);
  }
});

test("if the member can't be saved, no login is left and no mail is sent", async () => {
  const email = newEmail();
  assert.equal(await inviteCashier(admin, { storeId: randomUUID(), name: "Ana", email }), "23503");
  assert.equal(await mailsTo(email), 0);
  await assertFree(email);
});

test("if the mail can't be sent, neither a login nor a member is left", async () => {
  const { id, owner } = await makeStore();
  const email = newEmail();
  const noMail = createAdminClient();
  noMail.auth.admin.inviteUserByEmail = () => visitor().auth.admin.inviteUserByEmail(email);
  assert.ok(await inviteCashier(noMail, { storeId: id, name: "Ana", email }));
  assert.equal((await owner.client.rpc("list_cashiers")).data?.length, 1);
  await assertFree(email);
});

test("the same invite sent five times at once makes one cashier", async () => {
  const { id, owner } = await makeStore();
  const email = newEmail();
  const results = await Promise.all(Array.from({ length: 5 }, () => inviteCashier(admin, { storeId: id, name: "Ana", email })));
  assert.equal(results.filter((code) => code === null).length, 1);
  assert.equal((await owner.client.rpc("list_cashiers")).data?.length, 2);
});

test("only an active owner can list cashiers, and only their own", async () => {
  const { a, b } = await makeTwoStores();
  const list = async ({ client }: { client: ReturnType<typeof visitor> }) => {
    const { data, error } = await client.rpc("list_cashiers");
    assert.equal(error, null);
    return data!.map(({ user_id }) => user_id);
  };
  assert.deepEqual(await list(a.owner), [a.cashier.id]);
  assert.deepEqual(await list(b.owner), [b.cashier.id]);
  assert.deepEqual(await list(a.cashier), []);
  assert.deepEqual(await list(await makePerson()), []);
  assert.equal((await visitor().rpc("list_cashiers")).error?.code, "42501");

  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", a.owner.id)).error, null);
  assert.deepEqual(await list(a.owner), []);
});
