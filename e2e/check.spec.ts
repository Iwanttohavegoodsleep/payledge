import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { admin, alert, heading, join, signInNew } from "./helpers";
import { plainPicture } from "./photos";

const asCashier = (page: Page) => signInNew(page, (id) => join(id, true));
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

/** From the home page to the check screen, as a cashier does. The stand-in always reads the same receipt. */
async function scan(page: Page) {
  await page.goto("/");
  await page.getByRole("link", { name: "Scan a receipt" }).click();
  await choose(page);
  await page.getByRole("button", { name: "Use this photo" }).click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
}

async function choose(page: Page) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose from gallery" }).click();
  await (await chooser).setFiles({ name: "receipt.png", mimeType: "image/png", buffer: await plainPicture(page, 300, 600, "#eeeeee") });
  await expect(page.getByRole("img", { name: "Your receipt photo" })).toBeVisible();
}

test("scan, fix a digit and save: the fixed value is still there after a reload", async ({ page }) => {
  await asCashier(page);
  await scan(page);
  const photo = page.getByRole("img", { name: "The receipt photo" });
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(300);
  await expect(field(page, "Amount in pesos")).toHaveValue("480.00");
  await expect(field(page, "Reference number")).toHaveValue("9018 4421 0093");
  await expect(field(page, "Paid with")).toHaveValue("gcash");
  await noSidewaysScroll(page);

  await field(page, "Amount in pesos").fill("1,480.50");
  await page.getByRole("button", { name: "Save ₱1,480.50" }).click();
  await expect(heading(page, "Receipt saved")).toBeFocused();
  await page.reload();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("₱1,480.50")).toBeVisible();
  await expect(page.getByText(/payment received|money received|typed by hand/i)).toHaveCount(0);
  await noSidewaysScroll(page);

  // The scan page starts empty for the next customer.
  await page.getByRole("link", { name: "Scan another" }).click();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Your receipt photo" })).toHaveCount(0);
});

test("the same receipt again is already used, and leads to the first one", async ({ page }) => {
  await asCashier(page);
  await scan(page);
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  const first = page.url();

  // The warning is there before anything is saved.
  await scan(page);
  const warning = page.getByText(/^Already saved (on \w+ \d+ )?at \d+:\d\d [AP]M by Ana$/);
  await expect(warning).toBeInViewport();
  // It goes away while the number is another one.
  await field(page, "Reference number").fill("9018-44210094");
  await expect(warning).toHaveCount(0);
  await field(page, "Reference number").fill("9018-44210093");
  await expect(warning).toBeVisible();
  await field(page, "Paid with").selectOption("maya");
  await expect(warning).toHaveCount(0);
  await field(page, "Paid with").selectOption("gcash");
  await expect(warning).toBeVisible();
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Already used")).toBeFocused();
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(heading(page, "Already used")).toBeInViewport();
  await expect(page.getByText(/^Already saved (on \w+ \d+ )?at \d+:\d\d [AP]M by Ana, so this one is not counted\./)).toBeVisible();
  await noSidewaysScroll(page);
  await page.getByRole("link", { name: "See the first one" }).click();
  await expect(page).toHaveURL(first);
  await expect(heading(page, "Receipt saved")).toBeVisible();
});

test("the same receipt in another store gives no warning, and is saved", async ({ page, browser }) => {
  await asCashier(page);
  await scan(page);
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await asCashier(other);
  await scan(other);
  await expect(other.getByText(/already/i)).toHaveCount(0);
  await other.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(other, "Receipt saved")).toBeVisible();
});

test("a wrong value is marked, and what was typed stays", async ({ page }) => {
  await asCashier(page);
  await scan(page);
  await field(page, "Reference number").fill("NEW 123");
  await field(page, "Amount in pesos").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alert(page)).toHaveText("Type the amount in pesos, such as 480 or 1,250.50.");
  await expect(field(page, "Amount in pesos")).toHaveAttribute("aria-invalid", "true");
  await expect(field(page, "Reference number")).toHaveValue("NEW 123");

  await field(page, "Amount in pesos").fill("70");
  await field(page, "Paid with").selectOption("bank");
  // Not the "GCash" that the AI read.
  await expect(field(page, "Name of the bank")).toHaveValue("");
  await page.getByRole("button", { name: "Save ₱70.00" }).click();
  await expect(alert(page)).toHaveText("Type the name of the bank.");
  await expect(field(page, "Paid with")).toHaveValue("bank");
  await field(page, "Name of the bank").fill("BPI");
  await page.getByRole("button", { name: "Save ₱70.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("BPI")).toBeVisible();
});

test("a lost connection keeps the photo and the values, and trying again saves once", async ({ page }) => {
  const user = await asCashier(page);
  await page.goto("/scan");
  await choose(page);
  // The first send arrives, but its answer is lost.
  await page.route("**/api/receipts", async (route) => {
    await route.fetch();
    await route.abort();
  }, { times: 1 });
  await page.getByRole("button", { name: "Use this photo" }).click();
  await expect(alert(page)).toHaveText("Check your connection, then try again.");
  await page.getByRole("button", { name: "Use this photo" }).click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  expect((await admin().from("payments").select("id").eq("created_by", user)).data).toHaveLength(1);

  await field(page, "Amount in pesos").fill("99");
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Save ₱99.00" }).click();
  await expect(alert(page)).toHaveText("Check your connection, then try again.");
  await page.context().setOffline(false);
  // The receipt is saved, but the answer is lost.
  let once = false;
  const lost = new Promise<void>((done) =>
    page.route("**/scan/*", async (route) => {
      if (route.request().method() !== "POST" || once) return route.fallback();
      once = true;
      await route.fetch();
      await route.abort();
      done();
    }),
  );
  await page.getByRole("button", { name: "Save ₱99.00" }).click();
  // The message of the try before is still there, so it can't tell when this one is over.
  await lost;
  await expect(alert(page)).toHaveText("Check your connection, then try again.");
  const saved = await admin().from("payments").select("status, amount_centavos").eq("created_by", user);
  expect(saved.data).toEqual([{ status: "saved", amount_centavos: 9900 }]);
  await page.getByRole("button", { name: "Save ₱99.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
});

test("a photo the AI couldn't read can still be typed in", async ({ page }) => {
  const user = await asCashier(page);
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  const id = randomUUID();
  const path = `${data!.store_id}/${id}.jpg`;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  expect((await admin().storage.from("receipts").upload(path, jpeg, { contentType: "image/jpeg" })).error).toBeNull();
  expect((await admin().rpc("start_receipt", { payment_id: id, member_id: user, photo_path: path })).error).toBeNull();
  await page.goto(`/scan/${id}`);
  await expect(heading(page, "This receipt was not read")).toBeVisible();
  await expect(field(page, "Amount in pesos")).toHaveValue("");
  await expect(field(page, "Paid with")).toHaveValue("");
  await field(page, "Amount in pesos").fill("70");
  await field(page, "Reference number").fill("5021884173206");
  await field(page, "Paid with").selectOption("maya");
  await page.getByRole("button", { name: "Save ₱70.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand")).toBeVisible();
});

test("a cashier can't open the first receipt when it is a colleague's", async ({ page, browser }) => {
  const user = await asCashier(page);
  await scan(page);
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  const colleague = await (await browser.newContext()).newPage();
  await signInNew(colleague, async (user_id) => {
    const row = { user_id, store_id: data!.store_id, role: "cashier", display_name: "Leo" };
    expect((await admin().from("store_members").insert(row)).error).toBeNull();
  });
  await scan(colleague);
  await expect(colleague.getByText(/^Already saved at .* by Ana$/)).toBeVisible();
  await colleague.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(colleague, "Already used")).toBeVisible();
  await expect(colleague.getByRole("link", { name: "See the first one" })).toHaveCount(0);
});

test("leaving the check screen forgets what was typed", async ({ page }) => {
  await asCashier(page);
  await scan(page);
  await field(page, "Amount in pesos").fill("");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(alert(page)).toBeVisible();
  // As an app does it, without loading the page again.
  await page.goBack();
  await expect(heading(page, "Scan a receipt")).toBeVisible();
  await page.goForward();
  await expect(field(page, "Amount in pesos")).toHaveValue("480.00");
  await expect(alert(page)).toHaveCount(0);
});

test("only the person who took the photo can check it", async ({ page, browser }) => {
  const user = await asCashier(page);
  await scan(page);
  const url = page.url();
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();

  const owner = await (await browser.newContext()).newPage();
  await signInNew(owner, async (user_id) => {
    const row = { user_id, store_id: data!.store_id, role: "owner", display_name: "Leo" };
    expect((await admin().from("store_members").insert(row)).error).toBeNull();
  });
  await owner.goto(url);
  await expect(heading(owner, "Not checked yet")).toBeVisible();
  await expect(owner.getByRole("button", { name: /^Save/ })).toHaveCount(0);

  const stranger = await (await browser.newContext()).newPage();
  await signInNew(stranger, (id) => join(id, true, "owner"));
  for (const address of [url, "/scan/not-an-id", `/scan/${randomUUID()}`]) {
    await stranger.goto(address);
    await expect(heading(stranger, "There is no receipt here")).toBeVisible();
  }
});

test("the photo can be zoomed", async ({ page }) => {
  await asCashier(page);
  await scan(page);
  const photo = page.getByRole("img", { name: "The receipt photo" });
  const width = async () => (await photo.boundingBox())!.width;
  const small = await width();
  await page.getByRole("button", { name: "Zoom in" }).click();
  expect(await width()).toBeGreaterThan(small * 2);
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Zoom out" }).click();
  expect(await width()).toBeCloseTo(small, 0);
});
