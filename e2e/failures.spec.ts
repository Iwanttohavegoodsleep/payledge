import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { admin, alert, heading, join, password, signInNew } from "./helpers";
import { plainPicture } from "./photos";

const asCashier = (page: Page) => signInNew(page, (id) => join(id, true));
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const rowsOf = async (user: string) =>
  (await admin().from("payments").select("status, amount_centavos, ai_result").eq("created_by", user).order("captured_at")).data!;
/** The stand-in reads this text in the file, and gives the answer it names. */
const photoOf = (scenario: string) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(`stand-in:${scenario}`)]);

/** Scans a photo on the screen. On its way it is swapped for one that the stand-in answers with this scenario. */
async function scan(page: Page, scenario: string) {
  await page.goto("/scan");
  await page.route("**/api/receipts", async (route) => {
    const id = /name="id"\r\n\r\n([\w-]+)/.exec(route.request().postDataBuffer()!.toString("latin1"))![1];
    const photo = { name: "receipt.jpg", mimeType: "image/jpeg", buffer: photoOf(scenario) };
    await route.fulfill({ response: await page.request.post("/api/receipts", { multipart: { id, photo } }) });
  }, { times: 1 });
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Choose from gallery").click();
  await (await chooser).setFiles({ name: "receipt.png", mimeType: "image/png", buffer: await plainPicture(page, 300, 600, "#eeeeee") });
  await button(page, "Use this photo").click();
}

async function typeAndSave(page: Page) {
  await field(page, "Amount in pesos").fill("70");
  await field(page, "Reference number").fill("5021884173206");
  await field(page, "Paid with").selectOption("maya");
  await button(page, "Save ₱70.00").click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand")).toBeVisible();
}

for (const [scenario, title, canReadAgain] of [
  ["blurry", "We couldn't read the amount and the reference number", false],
  ["not_a_receipt", "Is this a receipt?", false],
  ["bad_json", "This receipt was not read", true],
  ["limit_reached", "Too many receipts at once", true],
] as const) {
  test(`${scenario}: says what is wrong, and the values can be typed`, async ({ page }) => {
    const user = await asCashier(page);
    await scan(page, scenario);
    await expect(heading(page, title)).toBeVisible();
    await expect(button(page, "Read it again")).toHaveCount(canReadAgain ? 1 : 0);
    await expect(button(page, "Take it again")).toBeVisible();
    expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await typeAndSave(page);
    expect(await rowsOf(user)).toMatchObject([{ status: "saved", amount_centavos: 7000 }]);
  });
}

test("reading again fails, and then works", async ({ page }) => {
  await asCashier(page);
  await scan(page, "limit_reached");
  await expect(heading(page, "Too many receipts at once")).toBeVisible();
  await button(page, "Read it again").click();
  await expect(alert(page)).toHaveText("That didn't work. Type what the photo shows, or try again later.");
  await page.context().setOffline(true);
  await button(page, "Read it again").click();
  await expect(alert(page)).toHaveText("Check your connection, then try again.");
  await page.context().setOffline(false);

  // The same draft, with a photo that can be read.
  const id = page.url().match(/scan\/([\w-]+)/)![1];
  const { data } = await admin().from("payments").select("image_path").eq("id", id).single();
  const photos = admin().storage.from("receipts");
  expect((await photos.update(data!.image_path!, photoOf("good"), { contentType: "image/jpeg" })).error).toBeNull();
  await button(page, "Read it again").click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  await expect(field(page, "Amount in pesos")).toHaveValue("480.00");
  await expect(field(page, "Reference number")).toHaveValue("9018 4421 0093");
  await expect(alert(page)).toHaveCount(0);
  await expect(page).toHaveURL(`/scan/${id}`);
});

test("after 200 readings the values can still be typed", async ({ page }) => {
  const user = await asCashier(page);
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  // A day that never ends, so that midnight can't start the count again.
  expect((await admin().from("stores").update({ ai_day: "2999-01-01", ai_reads: 200 }).eq("id", data!.store_id)).error).toBeNull();
  await scan(page, "good");
  await expect(heading(page, "No more readings today")).toBeVisible();
  await expect(button(page, "Read it again")).toHaveCount(0);
  await typeAndSave(page);
});

test("taking the photo again and discarding put the old one away", async ({ page }) => {
  const user = await asCashier(page);
  await scan(page, "blurry");
  await button(page, "Take it again").click();
  await expect(heading(page, "Scan a receipt")).toBeVisible();
  await expect.poll(async () => (await rowsOf(user)).map(({ status }) => status)).toEqual(["removed"]);

  await scan(page, "not_a_receipt");
  await button(page, "Discard").click();
  await button(page, "Keep it").click();
  await button(page, "Discard").click();
  await expect(page.getByText("Discard this receipt? You can't save it after that.")).toBeVisible();
  expect((await rowsOf(user)).map(({ status }) => status)).toEqual(["removed", "draft"]);
  await button(page, "Discard").click();
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await expect(page.getByText("Not saved yet")).toHaveCount(0);
  expect((await rowsOf(user)).map(({ status }) => status)).toEqual(["removed", "removed"]);
});

test("an unfinished receipt is still there after signing in again, only for who took it", async ({ page, browser }) => {
  const user = await asCashier(page);
  await page.goto("/");
  await expect(page.getByText("Not saved yet")).toHaveCount(0);
  await scan(page, "good");
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  await scan(page, "bad_json");
  await expect(heading(page, "This receipt was not read")).toBeVisible();
  await button(page, "Sign out").click();
  await expect(heading(page, "Sign in")).toBeVisible();
  const { data } = await admin().auth.admin.getUserById(user);
  await field(page, "Email").fill(data.user!.email!);
  await field(page, "Password").fill(password);
  await button(page, "Sign in").click();
  const list = page.getByRole("region", { name: "Not saved yet" }).getByRole("link");
  await expect(list).toHaveText([/^ReceiptTaken .*Not read$/, /^GCashTaken .*₱480\.00$/]);

  const store = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  const owner = await (await browser.newContext()).newPage();
  await signInNew(owner, async (user_id) => {
    const row = { user_id, store_id: store.data!.store_id, role: "owner", display_name: "Leo" };
    expect((await admin().from("store_members").insert(row)).error).toBeNull();
  });
  await expect(heading(owner, "Made-up Store")).toBeVisible();
  await expect(owner.getByText("Not saved yet")).toHaveCount(0);

  await list.last().click();
  await button(page, "Save ₱480.00").click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await page.getByRole("link", { name: "Back to my store" }).click();
  await expect(list).toHaveCount(1);
});

test("someone else can't have a receipt read again", async ({ page, browser }) => {
  await asCashier(page);
  await scan(page, "bad_json");
  await expect(heading(page, "This receipt was not read")).toBeVisible();
  const address = `/api/receipts/${page.url().match(/scan\/([\w-]+)/)![1]}/extract`;
  const other = await (await browser.newContext()).newPage();
  expect((await other.request.post(address)).status()).toBe(401);
  await asCashier(other);
  for (const path of [address, `/api/receipts/${randomUUID()}/extract`, "/api/receipts/not-an-id/extract"]) {
    expect((await other.request.post(path)).status()).toBe(404);
  }
});
