import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import type { Json } from "@/lib/database.types";
import { admin, heading, join, signInNew } from "./helpers";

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

test("a new store has an empty list, and other days can be opened", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await expect(page.getByTestId("day-total")).toHaveText("₱0.00");
  await expect(page.getByText("No receipts saved today yet. Scan a receipt to add one.")).toBeVisible();
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByText("No receipts were saved on this day.")).toBeVisible();
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page.getByText("No receipts saved today yet. Scan a receipt to add one.")).toBeVisible();
  for (const day of ["2026-02-30", "2999-01-01", "x"]) {
    await page.goto(`/?day=${day}`);
    await expect(page.getByText("No receipts saved today yet. Scan a receipt to add one.")).toBeVisible();
  }
  await page.goto("/?q=---");
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await expect(page.getByRole("heading", { name: "0 matching receipts" })).toBeVisible();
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

  // 4. Owner home page shows total ₱1,250.00 (500 + 750; duplicate excluded), BPI & GCash, Leo, and Used twice section.
  await page.goto("/");
  await expect(page.getByTestId("day-total")).toHaveText("₱1,250.00");
  await expect(page.getByRole("heading", { name: "Used twice" })).toBeVisible();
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
  await expect(heading(page, "This receipt was removed")).toBeVisible();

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
