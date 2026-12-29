import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Json } from "@/lib/database.types";
import { createClient } from "@supabase/supabase-js";
import { sql } from "../test/db/helpers/sql";
import { admin, heading, join, newEmail, password, signInNew } from "./helpers";

const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

async function seedPayment(opts: {
  storeId: string;
  userId: string;
  provider: "gcash" | "maya" | "bank" | "other";
  providerName?: string;
  amount: number;
  reference: string;
  aiResult?: Json;
  confirm?: boolean;
}) {
  const id = randomUUID();
  const path = `${opts.storeId}/${id}.jpg`;
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  expect((await admin().storage.from("receipts").upload(path, jpeg, { contentType: "image/jpeg" })).error).toBeNull();
  expect((await admin().rpc("start_receipt", { payment_id: id, member_id: opts.userId, photo_path: path })).error).toBeNull();
  if (opts.aiResult !== undefined) {
    expect(
      (await admin().rpc("save_extraction", { payment_id: id, new_reading: opts.aiResult, model: "gemini-stand-in:good" })).error,
    ).toBeNull();
  }
  return id;
}

/** A cashier of this store who is signed in without a page. */
async function createPerson(store_id: string) {
  const email = newEmail();
  const { data } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  const row = { user_id: data.user!.id, store_id, role: "cashier", display_name: "Leo" };
  expect((await admin().from("store_members").insert(row)).error).toBeNull();
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  });
  expect((await client.auth.signInWithPassword({ email, password })).error).toBeNull();
  return { id: data.user!.id, client };
}

test("a new store has an empty list, and other days can be opened", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await expect(page.getByTestId("day-total")).toHaveText("₱0.00");
  await expect(page.getByRole("heading", { name: "No receipts yet today" })).toBeVisible();
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page.getByRole("heading", { name: "No receipts yet today" })).toBeVisible();
  for (const day of ["0100-01-01", "2026-02-30", "2999-01-01", "x"]) {
    await page.goto(`/?day=${day}`);
    await expect(page.getByRole("heading", { name: "No receipts yet today" })).toBeVisible();
  }
  await page.goto("/?q=---");
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await expect(page.getByRole("heading", { name: "0 matching receipts" })).toBeVisible();
  await noSidewaysScroll(page);
});

test("the search keeps the day, and coming back to the list shows what others saved meanwhile", async ({ page }) => {
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", owner).single();
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  const before = page.url();
  const search = page.getByLabel("Search by reference number");
  await search.fill("nothing like it");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { name: "0 matching receipts" })).toBeVisible();
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(before);
  await expect(search).toHaveValue("");
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page).toHaveURL("/");

  await search.fill("typed and left");
  await page.getByRole("link", { name: "Staff" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /cashier/i })).toBeVisible();
  // Another person saves a receipt on their own phone.
  const other = await createPerson(data!.store_id);
  const id = await seedPayment({ storeId: data!.store_id, userId: other.id, provider: "maya", amount: 7000, reference: "x" });
  const saved = await other.client.rpc("confirm_payment", {
    payment_id: id, new_provider: "maya", new_provider_name: "", new_amount: 7000, new_reference: "AB-1",
  });
  expect(saved.data).toBe("saved");
  await page.goBack();
  await expect(page.getByTestId("day-total")).toHaveText("₱70.00");
  await expect(page.getByText(/^All of it came in at \d+ [AP]M\./)).toBeVisible();
  await expect(search).toHaveValue("");
});

test("on a day open from 5 AM to 10 PM, no bar covers the next one", async ({ page }) => {
  const owner = await signInNew(page, (id) => join(id, true, "owner"));
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", owner).single();
  const { id: userId, client } = await createPerson(data!.store_id);
  for (const time of ["05:20", "22:20"]) {
    const id = await seedPayment({ storeId: data!.store_id, userId, provider: "maya", amount: 7000, reference: "x" });
    const saved = await client.rpc("confirm_payment", {
      payment_id: id, new_provider: "maya", new_provider_name: "", new_amount: 7000, new_reference: `AB-${time}`,
    });
    expect(saved.data).toBe("saved");
    expect(sql(`update public.payments set captured_at = '2026-01-05T${time}:00+08:00' where id = '${id}'`)).toBe("");
  }
  await page.goto("/?day=2026-01-05");
  const chart = page.getByRole("img", { name: "Sales by hour: 5 AM ₱70.00: GCash ₱70.00; 10 PM ₱70.00: GCash ₱70.00" });
  await expect(chart).toBeVisible();
  const boxes = await chart.locator("[data-bar]").evaluateAll((bars) =>
    bars.map((bar) => bar.getBoundingClientRect()).map(({ left, right }) => ({ left, right })),
  );
  expect(boxes).toHaveLength(18);
  boxes.slice(1).forEach(({ left }, index) => expect(left).toBeGreaterThan(boxes[index].right));
  await noSidewaysScroll(page);
});

test("owner sees daily total, provider/cashier breakdown, duplicates, search, tick arrived and remove", async ({ page, browser }) => {
  const ownerId = await signInNew(page, (id) => join(id, true, "owner"));
  const { data: storeRow } = await admin().from("store_members").select("store_id").eq("user_id", ownerId).single();
  const storeId = storeRow!.store_id;

  const cashierPage = await (await browser.newContext()).newPage();
  const cashierId = await signInNew(cashierPage, async (user_id) => {
    expect(
      (await admin().from("store_members").insert({ user_id, store_id: storeId, role: "cashier", display_name: "Leo" })).error,
    ).toBeNull();
  });

  // 1. Cashier saves an edited GCash receipt (AI read 48000, cashier saved 50000).
  const ref1 = `REF-${randomUUID().slice(0, 6).toUpperCase()} 11`;
  const p1 = await seedPayment({
    storeId,
    userId: cashierId,
    provider: "gcash",
    amount: 50000,
    reference: ref1,
    aiResult: {
      is_receipt: true,
      amount_centavos: 48000,
      reference_number: ref1,
      provider: "gcash",
      provider_name: "GCash",
      paid_at: null,
      unreadable_reasons: [],
    },
  });
  await cashierPage.goto(`/scan/${p1}`);
  await field(cashierPage, "Amount in pesos").fill("500");
  await cashierPage.getByRole("button", { name: "Save ₱500.00" }).click();
  await expect(heading(cashierPage, "Receipt saved")).toBeVisible();

  // 2. Cashier scans a duplicate of ref1 (must not count toward total).
  const pDup = await seedPayment({ storeId, userId: cashierId, provider: "gcash", amount: 50000, reference: ref1 });
  await cashierPage.goto(`/scan/${pDup}`);
  await field(cashierPage, "Amount in pesos").fill("500");
  await field(cashierPage, "Reference number").fill(ref1);
  await field(cashierPage, "Paid with").selectOption("gcash");
  await cashierPage.getByRole("button", { name: "Save ₱500.00" }).click();
  await expect(heading(cashierPage, "Already used")).toBeVisible();

  // 3. Owner saves a typed-by-hand BPI bank receipt (75000).
  const ref2 = `BPI-${randomUUID().slice(0, 6).toUpperCase()}`;
  const p2 = await seedPayment({ storeId, userId: ownerId, provider: "bank", providerName: "BPI", amount: 75000, reference: ref2 });
  await page.goto(`/scan/${p2}`);
  await field(page, "Amount in pesos").fill("750");
  await field(page, "Reference number").fill(ref2);
  await field(page, "Paid with").selectOption("bank");
  await field(page, "Name of the bank").fill("BPI");
  await page.getByRole("button", { name: "Save ₱750.00" }).click();
  await expect(heading(page, "Receipt saved")).toBeVisible();

  // 4. Owner home page shows total ₱1,250.00 (500 + 750; duplicate excluded), BPI & GCash, Leo, and the one that was used twice.
  await page.goto("/");
  await expect(page.getByTestId("day-total")).toHaveText("₱1,250.00");
  await expect(page.getByRole("heading", { name: "This receipt was used twice" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How people paid" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "By cashier" })).toBeVisible();
  await expect(page.getByText("BPI").first()).toBeVisible();
  await expect(page.getByText("Leo").first()).toBeVisible();
  await noSidewaysScroll(page);

  // 5. Search by reference number with different spaces/dashes finds it.
  const spacedSearch = ref1.replace(/-/g, " ");
  await page.getByLabel("Search by reference number").fill(spacedSearch);
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("heading", { name: /matching receipt/ })).toBeVisible();
  await expect(page.getByText(ref1).first()).toBeVisible();
  await noSidewaysScroll(page);

  // 6. Owner opens p1 detail: sees Edited label, ticks arrived, unticks arrived, then removes it.
  await page.goto(`/scan/${p1}`);
  await expect(page.getByText("Edited")).toBeVisible();
  await page.getByRole("button", { name: "It arrived" }).click();
  await expect(page.getByRole("button", { name: "Untick" })).toBeVisible();
  await page.getByRole("button", { name: "Untick" }).click();
  await expect(page.getByRole("button", { name: "It arrived" })).toBeVisible();

  // It asks first, and a double tap removes nothing.
  await page.getByRole("button", { name: "Remove" }).dblclick();
  // Time for a request that must not be there.
  await page.waitForLoadState("networkidle");
  expect((await admin().from("payments").select("status").eq("id", p1).single()).data).toEqual({ status: "saved" });
  await page.reload();
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("button", { name: "Remove" })).toBeFocused();
  await expect(page.getByRole("button", { name: "It arrived" })).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Remove this receipt? It leaves the total, and you can't bring it back.")).toBeVisible();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(heading(page, "This receipt was removed")).toBeFocused();

  // Total drops to ₱750.00 after removing p1.
  await page.goto("/");
  await expect(page.getByTestId("day-total")).toHaveText("₱750.00");

  // 7. Because p1 was removed, ref1 can now be saved again.
  const pAgain = await seedPayment({ storeId, userId: cashierId, provider: "gcash", amount: 50000, reference: ref1 });
  await cashierPage.goto(`/scan/${pAgain}`);
  await field(cashierPage, "Amount in pesos").fill("500");
  await field(cashierPage, "Reference number").fill(ref1);
  await field(cashierPage, "Paid with").selectOption("gcash");
  await cashierPage.getByRole("button", { name: "Save ₱500.00" }).click();
  await expect(heading(cashierPage, "Receipt saved")).toBeVisible();
  await expect(cashierPage.getByText("Typed by hand")).toBeVisible();

  // 8. Cashier sees only their own receipts and NO tick/remove buttons.
  await expect(cashierPage.getByRole("button", { name: "It arrived" })).toHaveCount(0);
  await expect(cashierPage.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await cashierPage.goto("/");
  await expect(cashierPage.getByTestId("day-total")).toHaveText("₱500.00");
  await expect(cashierPage.getByText("BPI")).toHaveCount(0);
  await noSidewaysScroll(cashierPage);
});
