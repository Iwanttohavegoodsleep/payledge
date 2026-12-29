import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { sql } from "../test/db/helpers/sql";
import { admin, join, signInNew } from "./helpers";

test("the owner checks receipts one by one, and a double tap ticks only one", async ({ page }) => {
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
  const ids = ["09:01", "09:02", "09:03", "10:04", "10:05", "11:06"].map((time, index) => add(time, `R-${index}`));
  const second = add("11:07", "R-0", ids[0]);
  const ticked = async () =>
    (await admin().from("payments").select("reference_number").eq("store_id", data!.store_id).not("arrived_at", "is", null)).data!.map(
      ({ reference_number }) => reference_number,
    );

  await page.goto("/?day=2026-01-05");
  await expect(page.getByRole("heading", { name: "Check these 7" })).toBeVisible();
  await expect(page.getByText("And 2 more. They show here when these are done.")).toBeVisible();
  // The one that was used twice is first, and it can be opened with the first one.
  await expect(page.getByText("This receipt was used twice")).toBeVisible();
  await expect(page.getByText("Ana saved it first, Jan 5, 9:01 AM. This one isn't in your total.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open this receipt" })).toHaveAttribute("href", `/scan/${second}`);
  await expect(page.getByRole("link", { name: "See the first one" })).toHaveAttribute("href", `/scan/${ids[0]}`);
  // It is also in the list below, where all of them are.
  await expect(page.getByText("Used twice, not counted")).toBeVisible();
  await expect(page.getByTestId("day-total")).toHaveText("₱420.00");
  await expect(page.getByRole("img", { name: "Sales by hour: 9 AM ₱210.00, 10 AM ₱140.00, 11 AM ₱70.00" })).toBeVisible();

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
