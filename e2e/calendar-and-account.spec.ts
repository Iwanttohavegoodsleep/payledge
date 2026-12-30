import { randomUUID } from "node:crypto";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { sql } from "../test/db/helpers/sql";
import { accountButton, admin, expectNormalSession, heading, join, mailLink, newEmail, password, signInNew } from "./helpers";

const dateButton = (page: Page) => page.getByRole("button", { name: /^Choose a day/ });
const calendar = (page: Page) => page.getByRole("dialog", { name: "Choose a day" });
const account = (page: Page) => page.getByRole("dialog", { name: "Account" });
/** The page hides what is too wide, so its own width says nothing. */
const fits = async (page: Page, sheet: Locator) => {
  const { x, y, width, height } = (await sheet.boundingBox())!;
  const screen = page.viewportSize()!;
  expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
  expect(x + width).toBeLessThanOrEqual(screen.width);
  expect(y + height).toBeLessThanOrEqual(screen.height);
};

/** The 15th of last month, on the clock of Manila. */
function lastMonth() {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 15)).toISOString().slice(0, 10);
}

async function addReceipt(user: string, day: string) {
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  const query = `insert into public.payments (id, store_id, created_by, provider, amount_centavos, reference_number, status, captured_at)
    values ('${randomUUID()}', '${data!.store_id}', '${user}', 'gcash', 48000, '${randomUUID()}', 'saved', '${day}T12:00:00+08:00')`;
  expect(sql(query)).toBe("");
}

test("a receipt of last month is found with the calendar", async ({ page }) => {
  const user = await signInNew(page, (id) => join(id, true, "owner"));
  const day = lastMonth();
  await addReceipt(user, day);

  await dateButton(page).click();
  await expect(calendar(page).getByRole("status")).toHaveText("No receipts in this month.");
  await expect(calendar(page).getByRole("button", { name: "Next month" })).toBeDisabled();
  await expect(calendar(page).getByRole("link", { name: /^Today, / })).toHaveAttribute("aria-current", "date");
  await calendar(page).getByRole("button", { name: "Month before" }).click();
  await expect(calendar(page).getByRole("status")).toHaveText("A dot means the day has receipts.");
  await expect(calendar(page).getByRole("link", { name: /receipt/ })).toHaveCount(1);
  await fits(page, calendar(page));
  await calendar(page).getByRole("link", { name: /, 1 receipt$/ }).click();
  await expect(page).toHaveURL(`/?day=${day}`);
  await expect(page.getByTestId("day-total")).toHaveText("₱480.00");
  await expect(calendar(page)).toBeHidden();

  // It opens on the month of the day that is shown.
  await dateButton(page).click();
  await expect(calendar(page).getByRole("link", { name: /, 1 receipt$/ })).toHaveAttribute("aria-current", "date");
  await calendar(page).getByRole("link", { name: "Go to today" }).click();
  await expect(page).toHaveURL("/");
  await expect(calendar(page)).toBeHidden();
});

test("the calendar works with a keyboard, and is closed after the Back button", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  await dateButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(calendar(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(calendar(page)).toBeHidden();
  await expect(dateButton(page)).toBeFocused();

  await page.getByRole("link", { name: "Staff" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /cashier/i })).toBeVisible();
  await page.getByRole("link", { name: "Receipts" }).click();
  await dateButton(page).click();
  await expect(calendar(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: /cashier/i })).toBeVisible();
  await expect(calendar(page)).toBeHidden();
  await page.goForward();
  await expect(page.getByTestId("day-total")).toBeVisible();
  await expect(calendar(page)).toBeHidden();

  // Another day is the same page with another address.
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  await dateButton(page).click();
  await expect(calendar(page)).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "No receipts yet today" })).toBeVisible();
  await expect(calendar(page)).toBeHidden();
});

test("the keyboard stays in the calendar at the last month, and later days can't be chosen", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await dateButton(page).click();
  await calendar(page).getByRole("button", { name: "Month before" }).click();
  const next = calendar(page).getByRole("button", { name: "Next month" });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(next).toBeDisabled();
  await expect(next).toBeFocused();
  // Only the days up to today are links.
  const today = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", day: "numeric" }).format(new Date()));
  await expect(calendar(page).getByRole("table").getByRole("link")).toHaveCount(today);
});

test("a cashier sees dots only for their own receipts", async ({ page }) => {
  let other = "";
  const user = await signInNew(page, async (id) => {
    await join(id, true);
    const { data } = await admin().from("store_members").select("store_id").eq("user_id", id).single();
    const made = await admin().auth.admin.createUser({ email: newEmail(), password, email_confirm: true });
    other = made.data.user!.id;
    const row = { user_id: other, store_id: data!.store_id, role: "cashier", display_name: "Leo" };
    expect((await admin().from("store_members").insert(row)).error).toBeNull();
  });
  const day = lastMonth();
  await addReceipt(user, day);
  await addReceipt(other, day.replace(/15$/, "16"));
  await page.goto(`/?day=${day}`);
  await dateButton(page).click();
  await expect(calendar(page).getByRole("link", { name: /receipt/ })).toHaveCount(1);
  await expect(calendar(page).getByRole("link", { name: /, 1 receipt$/ })).toHaveAttribute("aria-current", "date");
});

test("the account is closed after the Back button, and a new link can be asked for", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await page.getByRole("link", { name: "Day before" }).click();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  await accountButton(page).click();
  await account(page).getByRole("button", { name: "Change password" }).click();
  await expect(account(page).getByRole("status")).toContainText("We sent a link");
  await page.goBack();
  await expect(page.getByRole("heading", { name: "No receipts yet today" })).toBeVisible();
  await expect(account(page)).toBeHidden();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
  await expect(account(page)).toBeHidden();
  await accountButton(page).click();
  await expect(account(page).getByRole("button", { name: "Change password" })).toBeVisible();
});

test("without a connection the calendar says so, and still opens any day", async ({ page }) => {
  await signInNew(page, (id) => join(id, true));
  await page.route("**/api/receipt-days?*", (route) => route.abort());
  await dateButton(page).click();
  await expect(calendar(page).getByRole("status")).toHaveText("We couldn't check which days have receipts. You can still open any day.");
  await calendar(page).getByRole("button", { name: "Month before" }).click();
  await calendar(page).getByRole("link").nth(14).click();
  await expect(page).toHaveURL(`/?day=${lastMonth()}`);
  await expect(page.getByRole("heading", { name: "No receipts on this day" })).toBeVisible();
});

test("the account shows who is signed in, and changes the password with a link", async ({ page }) => {
  const user = await signInNew(page, (id) => join(id, true));
  const email = (await admin().auth.admin.getUserById(user)).data.user!.email!;
  await expect(accountButton(page)).toHaveText(/Ana/);
  await accountButton(page).click();
  await expect(account(page).getByText(email)).toBeVisible();
  await expect(account(page).getByText("Cashier at Made-up Store")).toBeVisible();
  await fits(page, account(page));
  await account(page).getByRole("button", { name: "Change password" }).click();
  await expect(account(page).getByRole("status")).toContainText(`We sent a link to ${email}.`);
  await page.goto(await mailLink(email));
  await page.getByLabel("Password").fill("another-horse-2");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(heading(page, "Made-up Store")).toBeVisible();
  await expectNormalSession(page);
});

test("closing the account while signing out still signs out", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 1000));
    await route.continue();
  });
  await page.evaluate(() => document.body.append("left behind"));
  await accountButton(page).click();
  await account(page).getByRole("button", { name: "Sign out" }).click();
  await page.keyboard.press("Escape");
  await expect(account(page)).toBeHidden();
  await expect(page).toHaveURL("/sign-in");
  // A full page load, so nothing of this person stays.
  await expect(page.getByText("left behind")).toHaveCount(0);
});

test("the calendar's data is only for a signed-in person of a store, and only for a real month", async ({ page }) => {
  const status = async (month: string) => (await page.request.get(`/api/receipt-days?month=${month}`)).status();
  expect(await status("2026-12")).toBe(401);
  await signInNew(page);
  expect(await status("2026-12")).toBe(403);
  await page.context().clearCookies();
  await signInNew(page, (id) => join(id, true));
  expect(await status("2026-12")).toBe(200);
  for (const month of ["", "2026-13", "1999-12", "x"]) expect(await status(month)).toBe(400);
});

test("the calendar still has its button and fits after turning the phone", async ({ page }) => {
  await signInNew(page, (id) => join(id, true, "owner"));
  await dateButton(page).click();
  await expect(calendar(page)).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.setViewportSize({ width: width < 768 ? 844 : 390, height });
  await expect(dateButton(page)).toBeInViewport();
  await expect(async () => fits(page, calendar(page))).toPass({ timeout: 3000 });
});
