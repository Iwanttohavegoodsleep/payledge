import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, test } from "node:test";
import { createGeminiStandIn, type ReceiptModelCaller } from "@/lib/gemini-stand-in";
import { photoLink, photoPath, readAgain, saveReceipt } from "@/lib/receipts";
import { admin, makePerson, makeStore, makeTwoStores, visitor } from "./helpers/stores";
import { remove, sql } from "./helpers/sql";

type Store = Awaited<ReturnType<typeof makeStore>>;
type Person = Store["owner"];
const DENIED = "42501";
const photoOf = (text: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(text)]);

let a: Store;
let b: Store;
before(async () => {
  ({ a, b } = await makeTwoStores());
});

const send = (store: Store, person: Person, options: Parameters<typeof saveReceipt>[2] = { standIn: "good" }, id: string = randomUUID(), text = id) =>
  saveReceipt(admin, { paymentId: id, storeId: store.id, userId: person.id, photo: photoOf(text) }, options)
    .then((outcome) => ({ id, path: photoPath(store.id, id), outcome }));

async function rowOf(id: string) {
  const { data, error } = await admin.from("payments").select().eq("id", id);
  assert.equal(error, null);
  assert.equal(data!.length, 1);
  return data![0];
}

async function storedPhotos(storeId: string) {
  const { data, error } = await admin.storage.from("receipts").list(storeId);
  assert.equal(error, null);
  return data!.map(({ name }) => name);
}

async function storedPhoto(path: string) {
  const { data, error } = await admin.storage.from("receipts").download(path);
  assert.equal(error, null);
  return Buffer.from(await data!.arrayBuffer());
}

/** Answers like the good stand-in, and remembers each photo it was given. */
function spy() {
  const seen: string[] = [];
  const good = createGeminiStandIn("good");
  const caller: ReceiptModelCaller = (input) => {
    seen.push(input.imageBase64);
    return good(input);
  };
  return { seen, caller };
}

const setReads = async (id: string, ai_day: string, ai_reads: number) =>
  assert.equal((await admin.from("stores").update({ ai_day, ai_reads }).eq("id", id)).error, null);
const readsOf = async (id: string) => (await admin.from("stores").select("ai_day, ai_reads").eq("id", id).single()).data!;

test("a photo is stored, with a draft and what the AI read", async () => {
  const { id, path, outcome } = await send(a, a.cashier);
  assert.equal(outcome?.problem, null);
  assert.equal(outcome?.reading?.amount_centavos, 48000);
  const row = await rowOf(id);
  assert.deepEqual(row.ai_result, outcome?.reading);
  assert.deepEqual(
    [row.status, row.store_id, row.created_by, row.image_path, row.ai_model, row.amount_centavos],
    ["draft", a.id, a.cashier.id, path, "gemini-stand-in:good", null],
  );
  assert.deepEqual(await storedPhoto(path), photoOf(id));
});

test("the same payment id again gives one row, one photo and one reading", async () => {
  const store = await makeStore();
  const { seen, caller } = spy();
  const id = randomUUID();
  const first = await send(store, store.cashier, { caller }, id, "first photo");
  const second = await send(store, store.cashier, { caller }, id, "second photo");
  assert.deepEqual(second.outcome, first.outcome);
  assert.equal(seen.length, 1);
  await rowOf(id);
  assert.deepEqual(await storedPhotos(store.id), [`${id}.jpg`]);
  assert.deepEqual(await storedPhoto(first.path), photoOf("first photo"));
});

test("ten sends of one payment at once give one row and one photo, and the same answer", async () => {
  const store = await makeStore();
  const id = randomUUID();
  const sent = await Promise.all(Array.from({ length: 10 }, () => send(store, store.cashier, { standIn: "good" }, id)));
  for (const { outcome } of sent) assert.deepEqual(outcome, sent[0].outcome);
  assert.equal(sent[0].outcome?.problem, null);
  await rowOf(id);
  assert.deepEqual(await storedPhotos(store.id), [`${id}.jpg`]);
});

test("when the AI fails, the photo and the draft are still there", async () => {
  for (const [options, problem] of [
    [{ standIn: "bad_json" }, "bad_json"],
    [{ standIn: "limit_reached" }, "rate_limited"],
    [{ standIn: "timeout", timeoutMs: 30 }, "timeout"],
    [{ caller: async () => { throw new Error("no internet"); } }, "provider_error"],
  ] as const) {
    const { id, path, outcome } = await send(a, a.cashier, options);
    assert.deepEqual(outcome, { reading: null, problem });
    const row = await rowOf(id);
    assert.deepEqual([row.status, row.ai_result, row.ai_model], ["draft", null, null]);
    assert.deepEqual(await storedPhoto(path), photoOf(id));
  }
});

test("after a failure, sending again reads the photo that was kept, not a new one", async () => {
  const id = randomUUID();
  await send(a, a.cashier, { standIn: "bad_json" }, id, "kept");
  const { seen, caller } = spy();
  const { outcome } = await send(a, a.cashier, { caller }, id, "swapped");
  assert.equal(outcome?.problem, null);
  assert.deepEqual(seen, [photoOf("kept").toString("base64")]);
});

test("the first reading is never replaced", async () => {
  const { id, outcome } = await send(a, a.cashier);
  const { data } = await admin.rpc("save_extraction", { payment_id: id, new_reading: { amount_centavos: 1 }, model: "other" });
  assert.deepEqual(data, outcome?.reading);
  assert.equal((await rowOf(id)).ai_model, "gemini-stand-in:good");
});

test("a payment id of someone else is refused, and shows nothing of it", async () => {
  const { id, path } = await send(a, a.cashier);
  const before = await rowOf(id);
  const { seen, caller } = spy();
  for (const [store, person] of [[a, a.owner], [b, b.cashier]] as const) {
    assert.equal((await send(store, person, { caller }, id, "mine now")).outcome, null);
  }
  assert.equal(seen.length, 0);
  // The refused photo is not left behind.
  assert.ok(!(await storedPhotos(b.id)).includes(`${id}.jpg`));
  assert.deepEqual(await rowOf(id), before);
  assert.deepEqual(await storedPhoto(path), photoOf(id));
});

test("a removed cashier, or someone without a store, gets no draft", async () => {
  const store = await makeStore();
  assert.equal((await admin.from("store_members").update({ active: false }).eq("user_id", store.cashier.id)).error, null);
  for (const person of [store.cashier, await makePerson()]) assert.equal((await send(store, person)).outcome, null);
  assert.deepEqual((await admin.from("payments").select("id").eq("store_id", store.id)).data, []);
  assert.deepEqual(await storedPhotos(store.id), []);
});

test("a store gets 25 readings a day, and drafts are still saved after that", async () => {
  const store = await makeStore();
  await send(store, store.cashier);
  const { ai_day, ai_reads } = await readsOf(store.id);
  assert.equal(ai_day, new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()));
  assert.equal(ai_reads, 1);

  await setReads(store.id, ai_day!, 22);
  const { seen, caller } = spy();
  const sent = await Promise.all(Array.from({ length: 6 }, () => send(store, store.cashier, { caller })));
  assert.equal(seen.length, 3);
  assert.equal(sent.filter(({ outcome }) => outcome?.problem === "daily_limit").length, 3);
  for (const { id } of sent) assert.equal((await rowOf(id)).status, "draft");
  assert.deepEqual(await readsOf(store.id), { ai_day, ai_reads: 25 });

  await setReads(store.id, "2026-01-01", 25);
  assert.equal((await send(store, store.cashier)).outcome?.problem, null);
  assert.deepEqual(await readsOf(store.id), { ai_day, ai_reads: 1 });
});

test("the day of the limit follows the store's time zone, and never goes back", async () => {
  // These two are 25 hours apart, so their dates always differ.
  for (const timezone of ["Pacific/Kiritimati", "Pacific/Niue"]) {
    const store = await makeStore();
    assert.equal((await admin.from("stores").update({ timezone }).eq("id", store.id)).error, null);
    await send(store, store.cashier);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
    assert.deepEqual(await readsOf(store.id), { ai_day: today, ai_reads: 1 });
    await setReads(store.id, "2999-01-01", 20);
    await send(store, store.cashier);
    assert.deepEqual(await readsOf(store.id), { ai_day: "2999-01-01", ai_reads: 21 });
  }
});

test("a payment that is no longer a draft gets no reading", async () => {
  const read = await send(a, a.cashier);
  remove(read.id, a.cashier.id);
  assert.deepEqual((await send(a, a.cashier, undefined, read.id)).outcome, { reading: null, problem: "not_a_draft" });

  // Discarded while the AI was still reading.
  const id = randomUUID();
  const good = createGeminiStandIn("good");
  const caller: ReceiptModelCaller = (input) => {
    remove(id, a.cashier.id);
    return good(input);
  };
  assert.deepEqual((await send(a, a.cashier, { caller }, id)).outcome, { reading: null, problem: "not_a_draft" });
  assert.equal((await rowOf(id)).ai_result, null);

  // A slow second send, after the first one was read and discarded.
  const slow = randomUUID();
  const late: ReceiptModelCaller = async (input) => {
    assert.equal((await send(a, a.cashier, undefined, slow)).outcome?.problem, null);
    remove(slow, a.cashier.id);
    return good(input);
  };
  assert.deepEqual((await send(a, a.cashier, { caller: late }, slow)).outcome, { reading: null, problem: "not_a_draft" });
});

test("a reference can be saved once for each store and provider, until it is removed", async () => {
  const save = async (store: Store, reference: string, provider = "gcash") => {
    const { id } = await send(store, store.cashier);
    const values = `provider = '${provider}', amount_centavos = 7000, reference_number = '${reference}'`;
    return { id, error: sql(`update public.payments set status = 'saved', ${values} where id = '${id}'`) };
  };
  const first = await save(a, "ab 12-34");
  assert.equal(first.error, "");
  assert.equal((await rowOf(first.id)).reference_key, "AB1234");
  assert.match((await save(a, "AB1234")).error, /one_use_per_reference/);
  assert.equal((await save(a, "AB1234", "maya")).error, "");
  assert.equal((await save(b, "AB1234")).error, "");
  assert.match((await save(a, " - ")).error, /check constraint/);
  remove(first.id, a.owner.id);
  assert.equal((await save(a, "AB1234")).error, "");
});

test("a cashier reads their own payments and photos, the owner the whole store, others nothing", async () => {
  const store = await makeStore();
  const mine = await send(store, store.cashier);
  const owners = await send(store, store.owner);
  const both = [mine, owners];
  const stranger = await makePerson();
  const check = async ({ client }: Person, allowed: typeof both) => {
    const { data, error } = await client.from("payments").select("id").eq("store_id", store.id);
    assert.equal(error, null);
    assert.deepEqual(data!.map(({ id }) => id).sort(), allowed.map(({ id }) => id).sort());
    const listed = await client.storage.from("receipts").list(store.id);
    assert.deepEqual((listed.data ?? []).map(({ name }) => name).sort(), allowed.map(({ id }) => `${id}.jpg`).sort());
    for (const receipt of both) {
      const allow = allowed.includes(receipt);
      assert.equal((await client.storage.from("receipts").download(receipt.path)).error === null, allow);
      const link = await photoLink(client, receipt.path);
      assert.equal(link !== null, allow);
      if (link) assert.deepEqual(Buffer.from(await (await fetch(link)).arrayBuffer()), photoOf(receipt.id));
    }
  };
  await check(store.cashier, [mine]);
  await check(store.owner, both);
  for (const person of [b.owner, b.cashier, stranger]) await check(person, []);

  assert.equal((await visitor().from("payments").select()).error?.code, DENIED);
  assert.equal(await photoLink(visitor(), mine.path), null);
  const open = await fetch(admin.storage.from("receipts").getPublicUrl(mine.path).data.publicUrl);
  assert.equal(open.ok, false);

  assert.equal((await admin.from("store_members").update({ active: false }).eq("store_id", store.id)).error, null);
  await check(store.cashier, []);
  await check(store.owner, []);
});

test("a photo link stops after 5 minutes", async () => {
  const { path } = await send(a, a.cashier);
  const token = new URL((await photoLink(a.cashier.client, path))!).searchParams.get("token")!;
  const { iat, exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  assert.equal(exp - iat, 300);
});

test("nobody can write payments or photos, or call the server's functions", async () => {
  const { id, path } = await send(a, a.cashier);
  const before = await rowOf(id);
  for (const { id: user, client } of [a.cashier, a.owner, b.owner, { id: a.cashier.id, client: visitor() }]) {
    const row = { id: randomUUID(), store_id: a.id, created_by: user };
    const tries = [
      client.from("payments").insert(row),
      client.from("payments").upsert({ ...row, id }),
      client.from("payments").update({ status: "saved" }).eq("id", id),
      client.from("payments").delete().eq("id", id),
      client.rpc("start_receipt", { payment_id: row.id, member_id: user, photo_path: "x" }),
      client.rpc("ai_limit_reached", { for_store: a.id, app_limit: 1 }),
      client.rpc("old_photos", { at_most: 1 }),
      client.rpc("forget_deleted_photos"),
      client.rpc("save_extraction", { payment_id: id, new_reading: {}, model: "me" }),
    ];
    for (const { error } of await Promise.all(tries)) assert.equal(error?.code, DENIED);
    const photos = client.storage.from("receipts");
    const type = { contentType: "image/jpeg" };
    assert.ok((await photos.upload(photoPath(a.id, randomUUID()), photoOf("x"), type)).error);
    assert.ok((await photos.upload(path, photoOf("x"), { ...type, upsert: true })).error);
    assert.ok((await photos.update(path, photoOf("x"), type)).error);
    await photos.remove([path]);
    await photos.move(path, `${a.id}/moved.jpg`);
  }
  assert.deepEqual(await rowOf(id), before);
  assert.deepEqual(await storedPhoto(path), photoOf(id));
});

test("app code can't write payments either, not even with the secret key", async () => {
  const { id } = await send(a, a.cashier);
  assert.equal((await admin.from("payments").update({ status: "removed" }).eq("id", id)).error?.code, DENIED);
  assert.equal((await admin.from("payments").insert({ id: randomUUID(), store_id: a.id, created_by: a.cashier.id })).error?.code, DENIED);
  assert.equal((await admin.from("payments").delete().eq("id", id)).error?.code, DENIED);
});

const again = (store: Store, person: Person, paymentId: string, options: Parameters<typeof readAgain>[2] = { standIn: "good" }) =>
  readAgain(admin, { paymentId, storeId: store.id, userId: person.id }, options);

test("trying again reads the saved photo, and each try counts for the daily limit", async () => {
  const store = await makeStore();
  const { id } = await send(store, store.cashier, { standIn: "bad_json" }, undefined, "kept");
  assert.deepEqual(await again(store, store.cashier, id, { standIn: "limit_reached" }), { reading: null, problem: "rate_limited" });
  assert.equal((await readsOf(store.id)).ai_reads, 3);

  const { seen, caller } = spy();
  const outcome = await again(store, store.cashier, id, { caller });
  assert.equal(outcome?.reading?.amount_centavos, 48000);
  assert.deepEqual(seen, [photoOf("kept").toString("base64")]);
  assert.deepEqual((await rowOf(id)).ai_result, outcome?.reading);
  const { ai_day, ai_reads } = await readsOf(store.id);
  assert.equal(ai_reads, 4);
  // It was read, so asking again costs nothing.
  assert.deepEqual(await again(store, store.cashier, id, { caller }), outcome);
  assert.equal(seen.length, 1);
  assert.equal((await readsOf(store.id)).ai_reads, 4);

  const other = await send(store, store.cashier, { standIn: "bad_json" });
  await setReads(store.id, ai_day!, 25);
  assert.deepEqual(await again(store, store.cashier, other.id, { caller }), { reading: null, problem: "daily_limit" });
  assert.equal(seen.length, 1);
});

test("nobody can try again for someone else, and an unknown id makes no draft", async () => {
  const { id } = await send(a, a.cashier, { standIn: "bad_json" });
  const unknown = randomUUID();
  const { seen, caller } = spy();
  for (const [store, person, payment] of [[a, a.owner, id], [b, b.cashier, id], [a, a.cashier, unknown]] as const) {
    assert.equal(await again(store, person, payment, { caller }), null);
  }
  assert.equal(seen.length, 0);
  assert.deepEqual((await admin.from("payments").select("id").eq("id", unknown)).data, []);
  assert.equal((await rowOf(id)).ai_result, null);
});

test("all stores together stay under the app's limit, also at once, and one that is refused loses no reading", async () => {
  const stores = await Promise.all([makeStore(), makeStore(), makeStore()]);
  const start = (store: Store, app_limit: number) => {
    const payment_id = randomUUID();
    return admin.rpc("start_receipt", { payment_id, member_id: store.cashier.id, photo_path: photoPath(store.id, payment_id), app_limit }).single();
  };
  const reached = async (app_limit: number) => (await admin.rpc("ai_limit_reached", { for_store: stores[0].id, app_limit })).data;
  // Other tests read on the same day, so start from what is used now, to the exact number.
  let used = 50;
  while (await reached(used)) used += 50;
  while (!(await reached(used))) used--;
  const left = 40;
  const limit = used + left;
  const answers = await Promise.all(Array.from({ length: 60 }, (_, n) => start(stores[n % 3], limit)));
  for (const { error, data } of answers) assert.deepEqual([error, data?.is_draft], [null, true]);
  const read = answers.filter(({ data }) => data!.may_read).length;
  assert.ok(read > 0 && read <= left, `${read} readings`);
  assert.equal(await reached(limit), true);
  assert.equal(await reached(limit + 1000), false);
  const counts = await Promise.all(stores.map(({ id }) => readsOf(id)));
  assert.equal(counts.reduce((sum, { ai_reads }) => sum + ai_reads, 0), read);
});

test("the page knows that a store's readings are used up, by the store's day", async () => {
  const reachedBy = async (id: string, app_limit = 1_000_000_000) =>
    (await admin.rpc("ai_limit_reached", { for_store: id, app_limit })).data;
  for (const timezone of ["Asia/Manila", "Pacific/Kiritimati", "Pacific/Niue"]) {
    const store = await makeStore();
    assert.equal((await admin.from("stores").update({ timezone }).eq("id", store.id)).error, null);
    const day = (time: number) => new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(time);
    const [today, yesterday] = [day(Date.now()), day(Date.now() - 86_400_000)];
    assert.equal(await reachedBy(store.id), false);
    // No app limit at all, also before the first reading of the day.
    assert.equal(await reachedBy(store.id, 0), true);
    for (const [ai_day, reads, answer] of [[today, 25, true], [today, 24, false], [yesterday, 25, false]] as const) {
      await setReads(store.id, ai_day, reads);
      assert.equal(await reachedBy(store.id), answer, `${timezone} ${ai_day} ${reads}`);
    }
  }
});

test("the second try after a garbled answer counts too, and is not made when the readings are used up", async () => {
  const store = await makeStore();
  let calls = 0;
  const caller: ReceiptModelCaller = async () => {
    calls++;
    return "not json";
  };
  await send(store, store.cashier, { caller });
  const { ai_day, ai_reads } = await readsOf(store.id);
  assert.deepEqual([calls, ai_reads], [2, 2]);
  await setReads(store.id, ai_day!, 24);
  assert.equal((await send(store, store.cashier, { caller })).outcome?.problem, "bad_json");
  assert.deepEqual([calls, (await readsOf(store.id)).ai_reads], [3, 25]);
});

test("when the whole app used its readings, the photo and the draft are still saved", async () => {
  const before = process.env.AI_READS_PER_DAY;
  const { seen, caller } = spy();
  process.env.AI_READS_PER_DAY = "0";
  try {
    const { id, path, outcome } = await send(a, a.cashier, { caller });
    assert.deepEqual([outcome?.problem, seen.length, (await rowOf(id)).status], ["daily_limit", 0, "draft"]);
    assert.deepEqual(await storedPhoto(path), photoOf(id));
  } finally {
    process.env.AI_READS_PER_DAY = before;
  }
});
