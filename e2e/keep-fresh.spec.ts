import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { sql } from "../test/db/helpers/sql";
import { admin, heading, join, signInNew } from "./helpers";

test("an open list shows what others save, and a lost connection changes nothing", async ({ page, context }) => {
  await page.clock.install();
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", owner).single();
  const save = () =>
    expect(
      sql(`insert into public.payments (id, store_id, created_by, provider, status, amount_centavos, reference_number)
        values ('${randomUUID()}', '${data!.store_id}', '${owner}', 'gcash', 'saved', 7000, '${randomUUID()}')`),
    ).toBe("");
  const total = page.getByTestId("day-total");
  const search = page.getByLabel("Search by reference number");
  await expect(total).toHaveText("₱0.00");
  await search.fill("half typed");

  save();
  await page.clock.fastForward(16_000);
  await expect(total).toHaveText("₱70.00");
  await expect(search).toHaveValue("half typed");

  save();
  await context.setOffline(true);
  const failed = page.waitForEvent("requestfailed");
  await page.clock.fastForward(16_000);
  await failed;
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await expect(total).toHaveText("₱70.00");
  await context.setOffline(false);
  await page.clock.fastForward(16_000);
  await expect(total).toHaveText("₱140.00");
  await expect(search).toHaveValue("half typed");
});

test("signed out or turned off meanwhile, an open list goes to the right page without an error", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.install();
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  await expect(page.getByTestId("day-total")).toBeVisible();

  expect(sql(`update public.store_members set active = false where user_id = '${owner}'`)).toBe("");
  await page.clock.fastForward(16_000);
  await page.waitForURL("**/setup");
  expect(sql(`update public.store_members set active = true where user_id = '${owner}'`)).toBe("");
  await page.goto("/");
  await expect(page.getByTestId("day-total")).toBeVisible();

  await context.clearCookies();
  await page.clock.fastForward(16_000);
  await page.waitForURL("**/sign-in");
  await expect(heading(page, "Sign in")).toBeVisible();
  expect(errors).toEqual([]);
});
