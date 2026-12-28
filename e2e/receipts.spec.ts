import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { admin, join, signInNew } from "./helpers";

const jpeg = (size = 1000) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(size - 4, 1)]);
const file = (buffer: Buffer) => ({ name: "receipt.jpg", mimeType: "image/jpeg", buffer });
const limit = 4 * 1024 * 1024;

/** Sends a photo with the cookies of this page. */
async function send(page: Page, id: string, buffer = jpeg()) {
  const response = await page.request.post("/api/receipts", { multipart: { id, photo: file(buffer) }, maxRedirects: 0 });
  return { status: response.status(), body: await response.json() };
}

const rows = async (created_by: string) => (await admin().from("payments").select("id, status, ai_result").eq("created_by", created_by)).data;

test("a cashier sends a photo twice, and gets one draft with the reading", async ({ page }) => {
  const user = await signInNew(page, (id) => join(id, true));
  const id = randomUUID();
  const first = await send(page, id.toUpperCase());
  expect(first).toMatchObject({ status: 200, body: { id, problem: null, reading: { amount_centavos: 48000, provider: "gcash" } } });
  expect(await send(page, id, jpeg(limit))).toEqual(first);
  expect(await rows(user)).toEqual([{ id, status: "draft", ai_result: first.body.reading }]);
});

test("a payment id of someone else is refused", async ({ page, browser }) => {
  await signInNew(page, (id) => join(id, true));
  const id = randomUUID();
  expect((await send(page, id)).status).toBe(200);
  const other = await (await browser.newContext()).newPage();
  await signInNew(other, (user) => join(user, true));
  expect(await send(other, id)).toEqual({ status: 409, body: { problem: "id_taken" } });
});

test("wrong files and forms are refused, and nothing is saved", async ({ page }) => {
  const user = await signInNew(page, (id) => join(id, true));
  for (const bad of ["%PDF-1.7 renamed", "GIF89a", "<svg/>", ""]) {
    expect(await send(page, randomUUID(), Buffer.from(bad))).toEqual({ status: 415, body: { problem: "not_a_photo" } });
  }
  for (const size of [limit + 1, limit + 100_000]) {
    expect(await send(page, randomUUID(), jpeg(size))).toEqual({ status: 413, body: { problem: "too_big" } });
  }
  expect((await send(page, "../../other-store/photo")).status).toBe(400);
  const id = randomUUID();
  const post = (options: Parameters<Page["request"]["post"]>[1]) => page.request.post("/api/receipts", options);
  expect((await post({ multipart: { id } })).status()).toBe(400);
  expect((await post({ multipart: { id, photo: "text" } })).status()).toBe(400);
  expect((await post({ data: { id } })).status()).toBe(400);
  expect((await post({})).status()).toBe(400);
  expect(await rows(user)).toEqual([]);
});

test("someone signed out, without a store or turned off can't send a photo", async ({ page, browser }) => {
  const id = randomUUID();
  expect(await send(page, id)).toEqual({ status: 401, body: { problem: "signed_out" } });
  await signInNew(page);
  expect(await send(page, id)).toEqual({ status: 403, body: { problem: "no_store" } });
  const other = await (await browser.newContext()).newPage();
  const user = await signInNew(other, (user) => join(user, true));
  expect((await admin().from("store_members").update({ active: false }).eq("user_id", user)).error).toBeNull();
  expect(await send(other, id)).toEqual({ status: 403, body: { problem: "no_store" } });
  expect((await admin().from("payments").select("id").eq("id", id)).data).toEqual([]);
});
