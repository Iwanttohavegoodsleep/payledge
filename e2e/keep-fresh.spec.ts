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
