import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { deleteOldPhotos } from "@/lib/cleanup";
import { photoPath, saveReceipt } from "@/lib/receipts";
import { admin, makeStore } from "./helpers/stores";
import { sql } from "./helpers/sql";

const photo = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const photos = admin.storage.from("receipts");
const isStored = async (path: string) => (await photos.exists(path)).data;
const ok = (query: string) => assert.equal(sql(query), "");
const age = (path: string, time: string) =>
  ok(`update storage.objects set created_at = now() - interval '${time}' where name = '${path}';
      update public.payments set captured_at = now() - interval '${time}' where image_path = '${path}'`);

async function scan({ id: storeId, cashier }: Awaited<ReturnType<typeof makeStore>>) {
  const id = randomUUID();
  await saveReceipt(admin, { paymentId: id, storeId, userId: cashier.id, photo }, { standIn: "good" });
  return { id, path: photoPath(storeId, id) };
}
const rowOf = async (id: string) => (await admin.from("payments").select().eq("id", id).single()).data!;

test("photos go after 7 days and the values stay, also when the last run stopped halfway", async () => {
  const store = await makeStore();
  const [old, halfway, recent] = [await scan(store), await scan(store), await scan(store)];
  ok(`update public.payments set status = 'saved', provider = 'gcash', amount_centavos = 7000, reference_number = 'A1' where id = '${old.id}'`);
  // A photo whose payment was never made.
  const orphan = photoPath(store.id, randomUUID());
  assert.equal((await photos.upload(orphan, photo, { contentType: "image/jpeg" })).error, null);
  for (const path of [old.path, halfway.path, orphan]) age(path, "7 days 1 hour");
  age(recent.path, "6 days 23 hours");
  // The photo was deleted, but its payment still names it.
  assert.equal((await photos.remove([halfway.path])).error, null);
  const before = await rowOf(old.id);

  // One at a time, so it also has to go round.
  assert.ok((await deleteOldPhotos(admin, 1, 1000)) >= 2);
  for (const path of [old.path, orphan]) assert.equal(await isStored(path), false);
  assert.deepEqual(await rowOf(old.id), { ...before, image_path: null });
  assert.equal((await rowOf(halfway.id)).image_path, null);
  assert.equal(await isStored(recent.path), true);
  assert.equal((await rowOf(recent.id)).image_path, recent.path);
});

test("a run that stops early, or finds a photo it can't delete, still updates the receipts and leaves the rest for later", async () => {
  const store = await makeStore();
  const [first, second, gone] = [await scan(store), await scan(store), await scan(store)];
  age(first.path, "900 days");
  age(second.path, "899 days");
  age(gone.path, "8 days");
  assert.equal((await photos.remove([gone.path])).error, null);
  assert.equal(await deleteOldPhotos(admin, 1, 1), 1);
  assert.deepEqual([(await rowOf(first.id)).image_path, await isStored(second.path)], [null, true]);

  // Storage that says yes and deletes nothing.
  const stuck = { rpc: admin.rpc.bind(admin), storage: { from: () => ({ remove: async () => ({ data: [], error: null }) }) } };
  age(second.path, "899 days");
  const late = await scan(store);
  age(late.path, "8 days");
  assert.equal((await photos.remove([late.path])).error, null);
  await assert.rejects(deleteOldPhotos(stuck as unknown as typeof admin), /still there/);
  assert.equal((await rowOf(late.id)).image_path, null);
  assert.equal((await rowOf(second.id)).image_path, second.path);
  await deleteOldPhotos(admin);
  assert.equal(await isStored(second.path), false);
});

test("the daily run leaves a receipt alone when its photo is already gone", async () => {
  const store = await makeStore();
  const id = randomUUID();
  ok(`insert into public.payments (id, store_id, created_by, captured_at)
      values ('${id}', '${store.id}', '${store.owner.id}', now() - interval '8 days')`);
  // xmin changes each time the database writes the row.
  ok(`do $$ declare written xid; begin
        select xmin into strict written from public.payments where id = '${id}';
        perform public.forget_deleted_photos();
        if written <> (select xmin from public.payments where id = '${id}') then raise exception 'written again'; end if;
      end $$`);
});
