import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { admin, heading, join, signInNew } from "./helpers";
import { plainPicture } from "./photos";

const job = "/api/cleanup";
const allowed = { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } };

function sql(query: string) {
  execFileSync("docker", ["exec", "supabase_db_payledge", "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", query]);
}

/** Only the database can make a photo older. */
function age(path: string) {
  sql(`update storage.objects set created_at = now() - interval '8 days' where name = '${path}';
    update public.payments set captured_at = now() - interval '8 days' where image_path = '${path}'`);
}

test("only the scheduler can start the cleanup", async ({ request }) => {
  for (const authorization of ["", "Bearer ", "Bearer undefined", "Bearer wrong", process.env.CRON_SECRET!]) {
    expect((await request.get(job, { headers: { authorization } })).status()).toBe(401);
  }
  expect((await request.get(job)).status()).toBe(401);
});

test("after 7 days the photo is gone, and the receipt can still be saved and seen", async ({ page }) => {
  await signInNew(page, (id) => join(id, true));
  await page.goto("/scan");
  await expect(page.getByText("it is deleted after 7 days")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose from gallery" }).click();
  await (await chooser).setFiles({ name: "receipt.png", mimeType: "image/png", buffer: await plainPicture(page, 300, 600, "#eeeeee") });
  await page.getByRole("button", { name: "Use this photo" }).click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await expect(zoom).toBeVisible();

  const id = page.url().match(/scan\/([\w-]+)/)![1];
  const { data } = await admin().from("payments").select("image_path").eq("id", id).single();
  age(data!.image_path!);
  const old = { name: "Old demo", demo: true, created_at: "2026-01-01T00:00:00Z" };
  const demo = await admin().from("stores").insert(old).select("id").single();
  expect(demo.error).toBeNull();
  expect((await page.request.get(job, allowed)).status()).toBe(200);
  expect((await admin().storage.from("receipts").exists(data!.image_path!)).data).toBe(false);

  expect((await admin().from("stores").select("id").eq("id", demo.data!.id)).data).toEqual([]);

  // One that the AI never read can't be read any more either.
  const { data: read } = await admin().from("payments").select("ai_result").eq("id", id).single();
  sql(`update public.payments set ai_result = null where id = '${id}'`);
  await page.reload();
  await expect(heading(page, "The photo was deleted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read it again" })).toHaveCount(0);
  sql(`update public.payments set ai_result = '${JSON.stringify(read!.ai_result)}' where id = '${id}'`);
  await page.reload();
  await expect(heading(page, "The photo was deleted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Read it again" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Discard" })).toBeVisible();
  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("The photo was deleted. Photos are kept for 7 days.")).toBeVisible();
  await expect(zoom).toHaveCount(0);
});
