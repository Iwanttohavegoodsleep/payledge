import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { sql } from "../test/db/helpers/sql";
import { accountButton, admin, expectNormalSession, heading, join, mailLink, signInNew } from "./helpers";

const dateButton = (page: Page) => page.getByRole("button", { name: /^Choose a day/ });
const calendar = (page: Page) => page.getByRole("dialog", { name: "Choose a day" });
const account = (page: Page) => page.getByRole("dialog", { name: "Account" });
const fits = async (page: Page) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
};

/** The 15th of last month, on the clock of Manila. */
function lastMonth() {
  const [year, month] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(year, month - 2, 15)).toISOString().slice(0, 10);
}

async function addReceipt(user: string, day: string) {
  const { data } = await admin().from("store_members").select("store_id").eq("user_id", user).single();
  const query = `insert into public.payments (id, store_id, created_by, provider, amount_centavos, reference_number, status, captured_at)
    values ('${randomUUID()}', '${data!.store_id}', '${user}', 'gcash', 48000, 'AB-1', 'saved', '${day}T12:00:00+08:00')`;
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
  await fits(page);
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
});

test("without a connection the calendar says so, and still opens any day", async ({ page }) => {
  await signInNew(page, (id) => join(id, true));
  await page.route("**/*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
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
  await fits(page);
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
  await accountButton(page).click();
  await account(page).getByRole("button", { name: "Sign out" }).click();
  await page.keyboard.press("Escape");
  await expect(account(page)).toBeHidden();
  await expect(page).toHaveURL("/sign-in");
});
