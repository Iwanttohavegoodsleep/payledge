import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const password = "correct-horse-1";
const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

/** Signs a new person in, and waits for the page they land on. */
async function signInNew(page: Page, prepare?: (id: string) => Promise<void>) {
  const email = `${randomUUID()}@example.com`;
  const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  await prepare?.(data.user!.id);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  return data.user!.id;
}

/** Puts someone in a new store, as an invitation will. */
async function join(user_id: string, active: boolean) {
  const store = await admin().from("stores").insert({ name: "Made-up Store" }).select("id").single();
  expect(store.error).toBeNull();
  const row = { user_id, store_id: store.data!.id, role: "cashier", display_name: "Ana", active };
  expect((await admin().from("store_members").insert(row)).error).toBeNull();
}

const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });
const storeName = (page: Page) => page.getByLabel("Store name");
const ownerName = (page: Page) => page.getByLabel("Your name");

test("an owner sets up a store once", async ({ page }) => {
  await signInNew(page);
  await expect(heading(page, "Set up your store")).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL("/setup");

  await storeName(page).fill("   ");
  await ownerName(page).fill("Nena");
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Type the name of your store.");
  await expect(ownerName(page)).toHaveValue("Nena");
  await storeName(page).fill("x".repeat(81));
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Use at most 80 characters.");

  await storeName(page).fill("Made-up Store");
  await ownerName(page).fill("   ");
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Type your name.");
  await ownerName(page).fill("Nena");

  const longest = "W".repeat(80);
  await storeName(page).fill(longest);
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(heading(page, longest)).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.reload();
  await expect(heading(page, longest)).toBeVisible();
  await page.goto("/setup");
  await expect(page).toHaveURL("/");
});

test("a lost connection keeps what was typed", async ({ page, context }) => {
  await signInNew(page);
  await storeName(page).fill("Made-up Store");
  await ownerName(page).fill("Nena");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText("Check your connection, then try again.");
  await expect(storeName(page)).toHaveValue("Made-up Store");
  await expect(ownerName(page)).toHaveValue("Nena");
  await context.setOffline(false);
  await page.getByRole("button", { name: "Create store" }).click();
  await expect(heading(page, "Made-up Store")).toBeVisible();
});

test("two tabs and a double tap make one store", async ({ page, context }) => {
  const name = `Store ${randomUUID()}`;
  await signInNew(page);
  const second = await context.newPage();
  await second.goto("/setup");
  for (const tab of [page, second]) {
    await storeName(tab).fill(name);
    await ownerName(tab).fill("Nena");
  }
  await Promise.all([page, second].map((tab) => tab.getByRole("button", { name: "Create store" }).dblclick()));
  for (const tab of [page, second]) await expect(heading(tab, name)).toBeVisible();
  expect((await admin().from("stores").select("id").eq("name", name)).data).toHaveLength(1);
});

test("a cashier never sees setup, and a member who was turned off gets a clear message", async ({ page, browser, baseURL }) => {
  await signInNew(page, (id) => join(id, true));
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await page.goto("/setup");
  await expect(page).toHaveURL("/");

  const off = await (await browser.newContext({ baseURL })).newPage();
  await signInNew(off, (id) => join(id, false));
  await expect(heading(off, "Your access is turned off")).toBeVisible();
  await expect(off.getByRole("button", { name: "Create store" })).toHaveCount(0);
  await off.context().close();
});
