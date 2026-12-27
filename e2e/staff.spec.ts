import { expect, test, type Page } from "@playwright/test";
import { admin, ageInvite, alert, expectNormalSession, heading, join, mailLink, newEmail, password, signInNew } from "./helpers";

const asOwner = (page: Page) => signInNew(page, (id) => join(id, true, "owner"));

async function invite(page: Page, name: string, email: string) {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send invite" }).click();
}

async function accept(page: Page, link: string) {
  await page.goto(link);
  await expect(heading(page, "Join your store")).toBeVisible();
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Join" }).click();
}

const isFree = async (email: string) => !(await admin().auth.admin.createUser({ email })).error;

test("an owner invites a cashier, who joins on their own phone", async ({ page, browser, baseURL }) => {
  await asOwner(page);
  await page.getByRole("link", { name: "Staff" }).click();
  await expect(heading(page, "No cashiers yet")).toBeVisible();

  const email = newEmail();
  await invite(page, "   ", email);
  await expect(alert(page)).toHaveText("Type the name of the cashier.");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await invite(page, "Leo", email);
  await expect(page.locator("main").getByRole("status")).toContainText(`We sent an invite to ${email}.`);
  await expect(heading(page, "1 cashier")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Leo" })).toContainText("Not joined yet");
  await expect(page.getByLabel("Name")).toHaveValue("");
  await expect(page.getByLabel("Email")).toHaveValue("");
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  const link = await mailLink(email);
  expect(new URL(link).origin).toBe(new URL(baseURL!).origin);
  // A mail app that only opens the link must not use it up.
  expect((await fetch(link)).status).toBe(200);
  const phone = await (await browser.newContext({ baseURL })).newPage();
  await accept(phone, link);
  await expect(heading(phone, "Made-up Store")).toBeVisible();
  await expect(phone.getByText("Leo", { exact: true })).toBeVisible();
  await expectNormalSession(phone);
  await expect(phone.getByRole("link", { name: "Staff" })).toHaveCount(0);

  await phone.getByRole("button", { name: "Sign out" }).click();
  await expect(phone).toHaveURL("/sign-in");
  await phone.getByLabel("Email").fill(email);
  await phone.getByLabel("Password").fill(password);
  await phone.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(heading(phone, "Made-up Store")).toBeVisible();

  await page.reload();
  await expect(page.getByRole("listitem").filter({ hasText: "Leo" })).not.toContainText("Not joined yet");

  await accept(phone, link);
  await expect(alert(phone)).toHaveText("This link has expired or was already used.");
  await phone.context().close();
});

test("wrong and expired links say so, and an invited cashier can get a new one", async ({ page, browser, baseURL }) => {
  await asOwner(page);
  await page.goto("/staff");
  const email = newEmail();
  await invite(page, "Leo", email);
  const link = await mailLink(email);

  const phone = await (await browser.newContext({ baseURL })).newPage();
  for (const token of ["", "&token_hash=", "&token_hash=%20"]) {
    await phone.goto(`/auth/confirm?type=invite${token}`);
    await expect(heading(phone, "This link is not complete")).toBeVisible();
  }
  await accept(phone, link.replace(/token_hash=[^&]+/, "token_hash=wrong"));
  await expect(alert(phone)).toHaveText("This link has expired or was already used.");
  ageInvite(email);
  await accept(phone, link);
  await expect(alert(phone)).toHaveText("This link has expired or was already used.");
  // Supabase sends one mail a second to an address.
  await phone.waitForTimeout(1100);
  await phone.getByRole("link", { name: "Get a new link" }).click();
  await phone.getByLabel("Email").fill(email);
  await phone.getByRole("button", { name: "Email me a link" }).click();
  await expect(phone.getByRole("status")).toContainText(`If ${email} has an account`);
  await phone.goto(await mailLink(email, 2));
  await phone.getByLabel("Password").fill(password);
  await phone.getByRole("button", { name: "Save password" }).click();
  await expect(heading(phone, "Made-up Store")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Everyone has joined")).toBeVisible();
  await phone.context().close();
});

test("a misspelled email is marked, and nothing is saved", async ({ page }) => {
  await asOwner(page);
  await page.goto("/staff");
  for (const email of ["a..b@example.com", "a.@example.com", ".a@example.com", "a@example..com"]) {
    // The browser stops some of these itself. The server must too.
    await page.locator("form").last().evaluate((form: HTMLFormElement) => (form.noValidate = true));
    await invite(page, "Leo", email);
    await expect(alert(page)).toHaveText("That email address doesn't work. Check the spelling.");
    await expect(page.getByLabel("Email")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email")).toHaveValue(email);
  }
  await expect(heading(page, "No cashiers yet")).toBeVisible();
});

for (const [how, button] of [["sending an invite", "Send invite"], ["opening another page", "Receipts"]]) {
  test(`after the session ends, ${how} leaves nothing of the staff page behind`, async ({ page }) => {
    await asOwner(page);
    await page.goto("/staff");
    const email = newEmail();
    await invite(page, "Leo", email);
    await expect(heading(page, "1 cashier")).toBeVisible();
    await page.getByLabel("Name").fill("Mika");
    await page.getByLabel("Email").fill(newEmail());
    await page.context().clearCookies();
    await page.getByRole(button === "Receipts" ? "link" : "button", { name: button }).click();
    await expect(page).toHaveURL("/sign-in");
    // Also look in the pages that Next.js keeps hidden.
    await expect(async () => {
      expect(await page.evaluate(() => document.body.textContent!.includes("@example.com"))).toBe(false);
    }).toPass({ timeout: 5000 });
    await page.goBack();
    await expect(page).toHaveURL("/sign-in");
    await expect(page.getByText("@example.com")).toHaveCount(0);
  });
}

test("an email that already has an account gets a clear message", async ({ page }) => {
  await asOwner(page);
  const email = newEmail();
  expect(await isFree(email)).toBe(true);
  await page.goto("/staff");
  await invite(page, "Leo", email);
  await expect(alert(page)).toHaveText("That email already has a Payledge account. Use another one.");
  await expect(page.getByLabel("Name")).toHaveValue("Leo");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(heading(page, "No cashiers yet")).toBeVisible();
});

test("a cashier can't open staff or send an invite", async ({ page, browser, baseURL }) => {
  const phone = await (await browser.newContext({ baseURL })).newPage();
  await signInNew(phone, (id) => join(id, true));
  await expect(heading(phone, "Made-up Store")).toBeVisible();
  await phone.goto("/staff");
  await expect(phone).toHaveURL("/");

  // The owner's page, sent with the cashier's session.
  await asOwner(page);
  await page.goto("/staff");
  const email = newEmail();
  await page.getByLabel("Name").fill("Leo");
  await page.getByLabel("Email").fill(email);
  await page.context().clearCookies();
  await page.context().addCookies(await phone.context().cookies());
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page).toHaveURL("/");
  expect(await isFree(email)).toBe(true);
  await phone.context().close();
});
