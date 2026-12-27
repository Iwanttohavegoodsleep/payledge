import assert from "node:assert/strict";
import { test } from "node:test";
import { admin, makePerson, makeStore, visitor } from "./helpers/stores";

test("only a member who was turned off is told so", async () => {
  const { owner, cashier } = await makeStore();
  const ask = async (client: ReturnType<typeof visitor>) => (await client.rpc("am_i_turned_off")).data;
  assert.equal(await ask(owner.client), false);
  assert.equal(await ask(cashier.client), false);
  assert.equal(await ask((await makePerson()).client), false);

  const { error } = await admin.from("store_members").update({ active: false }).eq("user_id", cashier.id);
  assert.equal(error, null);
  assert.equal(await ask(cashier.client), true);
  assert.equal(await ask(owner.client), false);
  assert.equal((await visitor().rpc("am_i_turned_off")).error?.code, "42501");
});
