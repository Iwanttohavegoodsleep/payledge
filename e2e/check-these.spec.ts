import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { sql } from "../test/db/helpers/sql";
import { admin, heading, join, signInNew } from "./helpers";

async function ownerWithDay(page: Page) {
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", owner).single();
  const add = (time: string, reference: string, first?: string) => {
    const id = randomUUID();
    const done = sql(`insert into public.payments
      (id, store_id, created_by, provider, status, amount_centavos, reference_number, captured_at, duplicate_of)
      values ('${id}', '${data!.store_id}', '${owner}', 'gcash', '${first ? "duplicate" : "saved"}', 7000, '${reference}',
        '2026-01-05T${time}:00+08:00', ${first ? `'${first}'` : "null"})`);
    expect(done).toBe("");
    return id;
  };
  return { storeId: data!.store_id, add };
}

test("the owner checks receipts one by one, and a double tap ticks only one", async ({ page }) => {
  const { storeId, add } = await ownerWithDay(page);
  const ids = ["09:01", "09:02", "09:03", "10:04", "10:05", "11:06"].map((time, index) => add(time, `R-${index}`));
  const second = add("11:07", "R-0", ids[0]);
  const ticked = async () =>
    (await admin().from("payments").select("reference_number").eq("store_id", storeId).not("arrived_at", "is", null)).data!.map(
      ({ reference_number }) => reference_number,
    );

  await page.goto("/?day=2026-01-05");
  await expect(page.getByRole("heading", { name: "Check these 7" })).toBeVisible();
  await expect(page.getByText("And 1 more. They show here when these are done.")).toBeVisible();
  // The one that was used twice is first, and it can be opened with the first one.
  await expect(page.getByText("This receipt was used twice")).toBeVisible();
  await expect(page.getByText("Ana saved it first, Jan 5, 9:01 AM. This one isn't in your total.")).toBeVisible();
  // Its name has the number to look for, also for a screen reader.
  await expect(page.getByRole("link", { name: /Open this receipt.*R-0/ })).toHaveAttribute("href", `/scan/${second}`);
  await expect(page.getByRole("link", { name: "See the first one" })).toHaveAttribute("href", `/scan/${ids[0]}`);
  // It is also in the list below, where all of them are.
  await expect(page.getByText("Used twice, not counted").filter({ visible: true })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Receipts 7" })).toBeVisible();
  await expect(page.getByTestId("day-total")).toHaveText("₱420.00");
  await expect(page.getByRole("img", { name: "Sales by hour: 9 AM ₱210.00: GCash ₱210.00; 10 AM ₱140.00: GCash ₱140.00; 11 AM ₱70.00: GCash ₱70.00" })).toBeVisible();

  await page.getByRole("button", { name: /9:01 AM/ }).click();
  await page.getByRole("button", { name: "It arrived" }).dblclick();
  await expect(page.getByText("That one is done. Choose the next receipt.")).toBeFocused();
  await expect(page.getByRole("heading", { name: "Check these 6" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(await ticked()).toEqual(["R-0"]);

  await page.getByRole("button", { name: /9:02 AM/ }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await page.getByRole("button", { name: "It arrived" }).click();
  await expect(page.getByRole("heading", { name: "Check these 5" })).toBeVisible();
  await expect(page.getByText(/^And \d+ more/)).toHaveCount(0);
  expect((await ticked()).sort()).toEqual(["R-0", "R-1"]);
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("a receipt opens in its own place, also with a keyboard, and only one is open", async ({ page }) => {
  const { add } = await ownerWithDay(page);
  ["09:01", "09:02", "09:03"].forEach((time, index) => add(time, `R-${index}`));
  await page.goto("/?day=2026-01-05");
  const open = page.getByRole("link", { name: /Open this receipt/ });
  await expect(open).toHaveAccessibleName(/R-0/);
  await page.getByRole("button", { name: /9:03 AM/ }).focus();
  await page.keyboard.press("Enter");
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAccessibleName(/R-2/);
  await page.keyboard.press("Tab");
  await expect(open).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  // It says so where the receipt was, after the two that are left.
  await expect(page.getByText("That one is done. Choose the next receipt.")).toBeFocused();
  await expect(page.getByRole("region", { name: /Check these/ }).getByRole("listitem").nth(2)).toContainText("That one is done.");
});

test("a long day shows a few receipts first, and all of them after a press", async ({ page }) => {
  const { add } = await ownerWithDay(page);
  for (let minute = 10; minute < 22; minute++) add(`09:${minute}`, `R-${minute}`);
  await page.goto("/?day=2026-01-05");
  await expect(page.getByRole("heading", { name: "Receipts 12" })).toBeVisible();
  const rows = page.getByRole("region", { name: /^Receipts/ }).getByRole("link");
  await expect(rows).toHaveCount(8);
  await page.getByRole("button", { name: "Show all 12" }).click();
  await expect(rows).toHaveCount(12);
  await expect(rows.nth(8)).toBeFocused();
  await expect(page.getByTestId("day-total")).toHaveText("₱840.00");
});

test("receipts that were used twice never hide a payment to tick", async ({ page }) => {
  const { add } = await ownerWithDay(page);
  const first = add("09:00", "R-0");
  for (const minute of [1, 2, 3, 4, 5, 6]) add(`10:0${minute}`, "R-0", first);
  await page.goto("/?day=2026-01-05");
  await expect(page.getByRole("button", { name: /Not ticked yet/ })).toBeVisible();
});

test("after the last one the owner is told so, and a receipt saved later shows by itself", async ({ page }) => {
  const { add } = await ownerWithDay(page);
  add("09:00", "R-0");
  await page.goto("/?day=2026-01-05");
  await page.getByRole("button", { name: "It arrived" }).click();
  const done = page.getByText("All done. Every payment here is checked.");
  await expect(done).toBeFocused();

  add("10:00", "R-1");
  await page.getByRole("link", { name: /9:00 AM/ }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("link", { name: /Open this receipt.*R-1/ })).toBeVisible();
  await expect(done).toHaveCount(0);
  await expect(page.getByText("That one is done.")).toHaveCount(0);
});
