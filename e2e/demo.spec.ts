import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { admin, alert, heading, join, readSession, signInNew } from "./helpers";

async function openDemo(page: Page) {
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await expect(heading(page, "Bea's Store")).toBeVisible();
}
const total = (page: Page) => page.getByTestId("day-total");
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("a visitor scans a receipt, sees the duplicate warning, and finds both in the list", async ({ page }) => {
  await openDemo(page);
  await expect(total(page)).toHaveText("₱4,230.50");
  await noSidewaysScroll(page);
  const scan = page.getByRole("link", { name: "Scan a receipt" });

  await scan.click();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeHidden();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: /^A new payment/ }).click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  const photo = page.getByRole("img", { name: "The receipt photo" });
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(750);
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();

  await page.getByRole("link", { name: "Scan another" }).click();
  await page.getByRole("button", { name: /^One that was already used/ }).click();
  await expect(page.getByText(/^Already saved .* by Ana$/)).toBeVisible();
  await page.getByRole("button", { name: "Save ₱1,250.00" }).click();
  await expect(heading(page, "Already used")).toBeVisible();

  await page.getByRole("link", { name: "Back to my store" }).click();
  await expect(total(page)).toHaveText("₱4,710.50");
  await expect(page.getByRole("heading", { name: "Used twice" })).toBeVisible();
  await expect(page.getByRole("link", { name: /7003 846 175 390/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Used twice.*7003 552 908 114/ })).toBeVisible();

  // The next visit starts from the beginning again.
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(total(page)).toHaveText("₱4,230.50");
  await page.getByRole("button", { name: "Leave the demo" }).click();
  await expect(heading(page, "Sign in")).toBeVisible();
});

test("the blurry receipt is typed by hand", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("link", { name: "Scan a receipt" }).click();
  await page.getByRole("button", { name: /^A blurry photo/ }).click();
  await expect(heading(page, "We couldn't read the amount and the reference number")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read it again" })).toBeHidden();
  await page.getByLabel("Amount in pesos").fill("275");
  await page.getByLabel("Reference number", { exact: true }).fill("7003 861 442 075");
  await page.getByRole("button", { name: "Save ₱275.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand", { exact: true })).toBeVisible();
});

test("the demo refuses an uploaded photo and another reading, also when the route is called directly", async ({ page }) => {
  await openDemo(page);
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const id = randomUUID();
  const upload = await page.request.post("/api/receipts", {
    multipart: { id, photo: { name: "receipt.jpg", mimeType: "image/jpeg", buffer: jpeg } },
  });
  expect(upload.status()).toBe(403);
  expect(await upload.json()).toEqual({ problem: "demo" });
  expect((await admin().from("payments").select("id").eq("id", id)).data).toEqual([]);

  await page.getByRole("link", { name: "Scan a receipt" }).click();
  await page.getByRole("button", { name: /^A blurry photo/ }).click();
  await expect(page).toHaveURL(/\/scan\/[0-9a-f-]{36}$/);
  const again = await page.request.post(`/api/receipts/${page.url().split("/").at(-1)}/extract`);
  expect(again.status()).toBe(403);
  expect(await again.json()).toEqual({ problem: "demo" });
  const { user } = (await readSession(page)).session;
  const { data } = await admin().from("store_members").select("stores (ai_reads)").eq("user_id", user.id).single();
  expect(data).toEqual({ stores: { ai_reads: 0 } });
});

test("a visitor can't invite anyone", async ({ page }) => {
  await openDemo(page);
  await page.getByRole("link", { name: "Staff" }).click();
  await expect(heading(page, "2 cashiers")).toBeVisible();
  await expect(page.getByText("In your own store, you type a name and an email here.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send invite" })).toBeHidden();
  await noSidewaysScroll(page);
});

test("a double tap scans once, and leaving during a scan stays on the page they went to", async ({ page }) => {
  await openDemo(page);
  const { user } = (await readSession(page)).session;
  const drafts = async () =>
    (await admin().from("payments").select("id").eq("created_by", user.id).eq("status", "draft")).data!.length;
  await page.getByRole("link", { name: "Scan a receipt" }).click();
  await page.getByRole("button", { name: /^A new payment/ }).dblclick();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  expect(await drafts()).toBe(1);

  await page.goto("/scan");
  // A slow connection, so there is time to leave.
  await page.route("**/scan", async (route) => {
    if (route.request().method() === "POST") await new Promise((next) => setTimeout(next, 1500));
    await route.continue();
  });
  const answered = page.waitForResponse((response) => response.request().method() === "POST");
  await page.getByRole("button", { name: /^A blurry photo/ }).click();
  await page.getByRole("link", { name: "Back" }).click();
  await answered;
  await page.waitForTimeout(500);
  await expect(page).toHaveURL("/");
  expect(await drafts()).toBe(2);
});

test("after a demo store is deleted, its visitor can start a new one", async ({ page }) => {
  await openDemo(page);
  const { user } = (await readSession(page)).session;
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user.id).single();
  const old = new Date(Date.now() - 25 * 3_600_000).toISOString();
  expect((await admin().from("stores").update({ created_at: old }).eq("id", data!.store_id)).error).toBeNull();
  expect((await admin().rpc("clear_old_demos")).error).toBeNull();
  await page.goto("/");
  await expect(heading(page, "This demo has ended")).toBeVisible();
  await expect(page.getByRole("button", { name: "Leave the demo" })).toBeVisible();
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(total(page)).toHaveText("₱4,230.50");
});

test("the server refuses an invite from a demo store, also without the page's help", async ({ page }) => {
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  await page.getByRole("link", { name: "Staff" }).click();
  await page.getByLabel("Name").fill("Leo");
  await page.getByLabel("Email").fill(`${randomUUID()}@example.com`);
  // The form is still on the screen, so this is the request that a visitor could make by hand.
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", owner).single();
  expect((await admin().from("stores").update({ demo: true }).eq("id", data!.store_id)).error).toBeNull();
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(alert(page)).toHaveText("You can't invite people in the demo.");
  expect((await admin().from("store_members").select("user_id").eq("store_id", data!.store_id)).data).toHaveLength(1);
});

test("someone with their own account is not taken into the demo", async ({ page, context }) => {
  // Opened before signing in, in another tab.
  const other = await context.newPage();
  await other.goto("/sign-in");
  await expect(other.getByRole("button", { name: "Try the demo" })).toBeVisible();
  const id = await signInNew(page);
  await other.getByRole("button", { name: "Try the demo" }).click();
  await expect(alert(other)).toBeHidden();
  await expect(other).toHaveURL("/setup");
  expect((await readSession(other)).session.user.id).toBe(id);
});
