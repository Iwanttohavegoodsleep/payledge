import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Json } from "@/lib/database.types";
import { admin, heading, join, signInNew } from "./helpers";

const asCashier = (page: Page) => signInNew(page, (id) => join(id, true));
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });

async function makeDraft(userId: string, opts: { reading?: Json; problem?: string } = {}) {
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", userId).single();
  const id = randomUUID();
  const path = `${data!.store_id}/${id}.jpg`;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  expect((await admin().storage.from("receipts").upload(path, jpeg, { contentType: "image/jpeg" })).error).toBeNull();
  expect((await admin().rpc("start_receipt", { payment_id: id, member_id: userId, photo_path: path })).error).toBeNull();
  if (opts.reading !== undefined) {
    expect(
      (await admin().rpc("save_extraction", { payment_id: id, new_reading: opts.reading, model: "gemini-stand-in:test" })).error,
    ).toBeNull();
  }
  if (opts.problem) {
    expect((await admin().rpc("record_extraction_problem", { payment_id: id, problem: opts.problem })).error).toBeNull();
  }
  return id;
}

test("blurry receipt shows why and saves as typed by hand", async ({ page }) => {
  const user = await asCashier(page);
  const id = await makeDraft(user, {
    reading: {
      is_receipt: true,
      amount_centavos: null,
      reference_number: null,
      provider: "gcash",
      provider_name: "GCash",
      paid_at: null,
      unreadable_reasons: ["Photo is blurry"],
    },
  });

  await page.goto(`/scan/${id}`);
  await expect(heading(page, "The photo is hard to read")).toBeVisible();
  await expect(page.getByText(/Photo is blurry/)).toBeVisible();
  await field(page, "Amount in pesos").fill("120");
  await field(page, "Reference number").fill("BLUR-9901");
  await page.getByRole("button", { name: "Save ₱120.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand")).toBeVisible();

  const { data } = await admin().from("payments").select("status, typed_by_hand").eq("id", id).single();
  expect(data).toEqual({ status: "saved", typed_by_hand: true });
});

test("not-a-receipt draft can be discarded and keeps its row as removed", async ({ page }) => {
  const user = await asCashier(page);
  const id = await makeDraft(user, {
    reading: {
      is_receipt: false,
      amount_centavos: null,
      reference_number: null,
      provider: null,
      provider_name: null,
      paid_at: null,
      unreadable_reasons: ["Not a payment receipt"],
    },
  });

  await page.goto(`/scan/${id}`);
  await expect(heading(page, "Is this a receipt?")).toBeVisible();
  await page.getByRole("button", { name: "Discard draft" }).click();
  await expect(heading(page, "This receipt was removed")).toBeVisible();

  const { data } = await admin().from("payments").select("status, removed_by").eq("id", id).single();
  expect(data).toEqual({ status: "removed", removed_by: user });
});

test("timed-out draft can retry reading and prefill the form", async ({ page }) => {
  const user = await asCashier(page);
  const id = await makeDraft(user, { problem: "timeout" });

  await page.goto(`/scan/${id}`);
  await expect(heading(page, "Reading timed out")).toBeVisible();
  await page.getByRole("button", { name: "Try reading again" }).click();
  await expect(heading(page, "Same as the photo?")).toBeVisible();
  await expect(field(page, "Amount in pesos")).toHaveValue("480.00");
  await expect(field(page, "Reference number")).toHaveValue("9018 4421 0093");

  await page.getByRole("button", { name: "Save ₱480.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand")).toHaveCount(0);
});

test("limit-reached draft shows a clear message and can be typed by hand", async ({ page }) => {
  const user = await asCashier(page);
  const id = await makeDraft(user, { problem: "daily_limit" });

  await page.goto(`/scan/${id}`);
  await expect(heading(page, "Reading limit reached")).toBeVisible();
  await field(page, "Amount in pesos").fill("250");
  await field(page, "Reference number").fill("LIM-4420");
  await field(page, "Paid with").selectOption("maya");
  await page.getByRole("button", { name: "Save ₱250.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();
  await expect(page.getByText("Typed by hand")).toBeVisible();
});

test("unfinished drafts survive sign-out and sign-in, and can be discarded from home", async ({ page }) => {
  const email = `draft-${randomUUID().slice(0, 8)}@example.com`;
  const password = "password1234";
  const created = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  expect(created.error).toBeNull();
  const userId = created.data.user!.id;
  await join(userId, true);
  const id = await makeDraft(userId, { problem: "timeout" });

  // Sign in, verify draft is visible, sign out, and sign in again.
  await page.goto("/sign-in");
  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Unfinished drafts" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  await field(page, "Email").fill(email);
  await field(page, "Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Unfinished drafts" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Reading timed out/ })).toBeVisible();

  await page.getByRole("button", { name: "Discard" }).click();
  await expect(page.getByRole("heading", { name: "Unfinished drafts" })).toHaveCount(0);

  const { data } = await admin().from("payments").select("status").eq("id", id).single();
  expect(data?.status).toBe("removed");
});
