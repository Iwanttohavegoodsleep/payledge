import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const mailbox = "http://127.0.0.1:54324/api/v1";
const password = "correct-horse-1";
const newEmail = () => `${randomUUID()}@example.com`;
const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

/** The link in the newest mail to this address, once `count` mails have arrived. */
async function mailLink(email: string, count = 1) {
  let id = "";
  await expect(async () => {
    const found = await (await fetch(`${mailbox}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    expect(found.messages).toHaveLength(count);
    id = found.messages[0].ID;
  }).toPass({ timeout: 10_000 });
  const { HTML } = await (await fetch(`${mailbox}/message/${id}`)).json();
  return (HTML as string).match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&");
}

async function makeOwner() {
  const email = newEmail();
  const { error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  return email;
}

async function signIn(page: Page, email: string, secret = password) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(secret);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

const ready = (page: Page) => page.getByRole("heading", { name: "Your account is ready" });
const alert = (page: Page) => page.locator("main").getByRole("alert");

test("an owner signs up, confirms, reloads, signs out and signs in again", async ({ page }) => {
  const email = newEmail();
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(`We sent a link to ${email}`);

  await page.goto("/sign-in");
  await signIn(page, email, "wrong-password");
  await expect(alert(page)).toHaveText("Wrong email or password. Check both, then try again.");
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password")).toHaveValue("");
  await signIn(page, email);
  await expect(alert(page)).toHaveText("Confirm your email first. Open the link we sent you.");
  // Supabase refuses a second mail right after the first. The button must stay, to try again.
  await expect(async () => {
    await page.getByRole("button", { name: "Send the link again" }).click({ timeout: 2000 });
    await expect(page.getByRole("status")).toContainText(email, { timeout: 1500 });
  }).toPass({ timeout: 10_000 });

  const link = await mailLink(email, 2);
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  // A mail app that only opens the link must not use it up.
  expect((await fetch(link)).status).toBe(200);
  await page.goto(link);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(ready(page)).toBeVisible();
  await page.reload();
  await expect(ready(page)).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await page.goBack();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText(email)).toHaveCount(0);

  await signIn(page, email);
  await expect(ready(page)).toBeVisible();

  // The link worked once. It can't be used again.
  await page.goto(link);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(alert(page)).toHaveText("This link has expired or was already used.");
});

test("a reset link changes the password and signs out other devices", async ({ page, browser, baseURL }) => {
  const email = await makeOwner();
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto("/sign-in");
  await signIn(other, email);
  await expect(ready(other)).toBeVisible();
  // Someone who picks up a signed-in phone can't choose a password without the mail.
  await other.goto("/new-password");
  await expect(other).toHaveURL("/forgot-password");

  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("status")).toContainText(`If ${email} has an account`);
  await page.goto(await mailLink(email));
  await page.getByRole("button", { name: "Choose a new password" }).click();
  await expect(page).toHaveURL("/new-password");
  await page.getByLabel("Password").fill("another-horse-2");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(ready(page)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await signIn(page, email);
  await expect(alert(page)).toContainText("Wrong email or password");
  await signIn(page, email, "another-horse-2");
  await expect(ready(page)).toBeVisible();

  await expireToken(other);
  await other.goto("/");
  await expect(other).toHaveURL("/sign-in");
  await other.context().close();
});

/** Makes the browser's access token look old, so the app must ask Supabase for a new one. */
async function expireToken(page: Page) {
  const cookies = (await page.context().cookies()).filter(({ name }) => /-auth-token(\.\d+)?$/.test(name));
  cookies.sort((a, b) => a.name.localeCompare(b.name));
  const packed = cookies.map(({ value }) => value).join("").replace("base64-", "");
  const session = { ...JSON.parse(Buffer.from(packed, "base64url").toString()), expires_at: 1 };
  const value = "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url");
  const name = cookies[0].name.replace(/\.\d+$/, "");
  const { domain, path } = cookies[0];
  await page.context().clearCookies();
  const parts = value.match(/.{1,3000}/g)!;
  await page.context().addCookies(
    parts.map((part, i) => ({ name: parts.length > 1 ? `${name}.${i}` : name, value: part, domain, path })),
  );
}

test("an old token is renewed, and an ended session goes to sign-in without the owner's email", async ({ page }) => {
  const email = await makeOwner();
  await page.goto("/sign-in");
  await signIn(page, email);
  await expect(ready(page)).toBeVisible();

  await expireToken(page);
  await page.reload();
  await expect(page.getByText(email)).toBeVisible();

  // Sign in elsewhere and end every session, like an owner who lost a phone.
  const elsewhere = admin();
  await elsewhere.auth.signInWithPassword({ email, password });
  await elsewhere.auth.signOut({ scope: "global" });
  await expireToken(page);
  // The page itself, before the browser follows the redirect.
  expect(await (await page.request.get("/")).text()).not.toContain(email);
  await page.reload();
  await expect(page).toHaveURL("/sign-in");
  await expect(page.getByText(email)).toHaveCount(0);
});

test("nothing typed is left behind when someone leaves the form", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("ana@example.com");
  await page.getByLabel("Password").fill("secret-secret");
  await page.getByRole("link", { name: "Create an account" }).click();
  await page.getByRole("link", { name: "I already have an account" }).click();
  await expect(page).toHaveURL("/sign-in");
  // Also look in the pages that Next.js keeps hidden.
  const typed = () => page.locator("input").evaluateAll((all) => all.map((input) => (input as HTMLInputElement).value).join(""));
  await expect.poll(typed).toBe("");
});
