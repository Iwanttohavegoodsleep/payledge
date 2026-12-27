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
  // Supabase sends one mail a second to an address.
  await page.waitForTimeout(1100);
  await page.getByRole("button", { name: "Send the link again" }).click();
  await expect(page.getByRole("status")).toContainText(`We sent a new link to ${email}`);

  const link = await mailLink(email, 2);
  expect(new URL(link).origin).toBe(new URL(page.url()).origin);
  // A mail app that only opens the link must not use it up.
  expect((await fetch(link)).status).toBe(200);
  await page.goto(link);
  await page.getByLabel("Password").fill(password);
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
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(alert(page)).toHaveText("This link has expired or was already used.");
});

test("a reset link changes the password and signs out other devices", async ({ page, browser, baseURL }) => {
  const email = await makeOwner();
  const other = await (await browser.newContext({ baseURL })).newPage();
  await other.goto("/sign-in");
  await signIn(other, email);
  await expect(ready(other)).toBeVisible();
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(page.getByRole("status")).toContainText(`If ${email} has an account`);
  await page.goto(await mailLink(email));
  await page.getByLabel("Password").fill("another-horse-2");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(ready(page)).toBeVisible();
  await expectNormalSession(page);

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

test("someone who signed up first with another person's email can't get into the account", async ({ page }) => {
  const email = newEmail();
  await createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false },
  }).auth.signUp({ email, password: "stranger-pass-1" });
  await page.waitForTimeout(1100);
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).toContainText(`We sent a link to ${email}`);
  await page.goto(await mailLink(email, 2));
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(ready(page)).toBeVisible();
  await expectNormalSession(page);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/sign-in");
  await signIn(page, email, "stranger-pass-1");
  await expect(alert(page)).toContainText("Wrong email or password");
  await signIn(page, email);
  await expect(ready(page)).toBeVisible();
});

test("signing up twice, or with a known address, shows the normal answer", async ({ page }) => {
  for (const email of [await makeOwner(), newEmail()]) {
    for (let i = 0; i < 2; i++) {
      await page.goto("/sign-up");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Create account" }).click();
      await expect(page.getByRole("status")).toContainText(`We sent a link to ${email}, unless it already has an account.`);
    }
  }
});

/** The session cookie, unpacked. */
async function readSession(page: Page) {
  const cookies = (await page.context().cookies()).filter(({ name }) => /-auth-token(\.\d+)?$/.test(name));
  cookies.sort((a, b) => a.name.localeCompare(b.name));
  const packed = cookies.map(({ value }) => value).join("").replace("base64-", "");
  return { cookies, session: JSON.parse(Buffer.from(packed, "base64url").toString()) };
}

/** A session from a mail link could change the password without the current one, so none may be left over. */
async function expectNormalSession(page: Page) {
  const { access_token } = (await readSession(page)).session;
  const { amr } = JSON.parse(Buffer.from(access_token.split(".")[1], "base64url").toString());
  expect(amr.map(({ method }: { method: string }) => method)).toEqual(["password"]);
}

/** Makes the browser's access token look old, so the app must ask Supabase for a new one. */
async function expireToken(page: Page) {
  const { cookies, session: current } = await readSession(page);
  const session = { ...current, expires_at: 1 };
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
