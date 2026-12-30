import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const mailbox = "http://127.0.0.1:54324/api/v1";
export const password = "correct-horse-1";
export const newEmail = () => `${randomUUID()}@example.com`;
export const admin = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
export const alert = (page: Page) => page.locator("main").getByRole("alert");
export const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name, exact: true });

export const accountButton = (page: Page) => page.getByRole("button", { name: /^Account, / });

export async function signOut(page: Page) {
  await accountButton(page).click();
  await page.getByRole("button", { name: "Sign out" }).click();
}

/** The link in the newest mail to this address, once `count` mails have arrived. */
export async function mailLink(email: string, count = 1) {
  let id = "";
  await expect(async () => {
    const found = await (await fetch(`${mailbox}/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json();
    expect(found.messages).toHaveLength(count);
    id = found.messages[0].ID;
  }).toPass({ timeout: 10_000 });
  const { HTML } = await (await fetch(`${mailbox}/message/${id}`)).json();
  return (HTML as string).match(/href="([^"]+)"/)![1].replaceAll("&amp;", "&");
}

/** Signs a new person in, and waits for the page they land on. */
export async function signInNew(page: Page, prepare?: (id: string) => Promise<void>) {
  const email = newEmail();
  const { data, error } = await admin().auth.admin.createUser({ email, password, email_confirm: true });
  expect(error).toBeNull();
  await prepare?.(data.user!.id);
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(accountButton(page)).toBeVisible();
  return data.user!.id;
}

/** Puts someone in a new store. */
export async function join(user_id: string, active: boolean, role = "cashier") {
  const store = await admin().from("stores").insert({ name: "Made-up Store" }).select("id").single();
  expect(store.error).toBeNull();
  const row = { user_id, store_id: store.data!.id, role, display_name: "Ana", active };
  expect((await admin().from("store_members").insert(row)).error).toBeNull();
}

/** The session cookie, unpacked. */
export async function readSession(page: Page) {
  const cookies = (await page.context().cookies()).filter(({ name }) => /-auth-token(\.\d+)?$/.test(name));
  cookies.sort((a, b) => a.name.localeCompare(b.name));
  const packed = cookies.map(({ value }) => value).join("").replace("base64-", "");
  return { cookies, session: JSON.parse(Buffer.from(packed, "base64url").toString()) };
}

/** A session from a mail link could change the password without the current one, so none may be left over. */
export async function expectNormalSession(page: Page) {
  const { access_token } = (await readSession(page)).session;
  const { amr } = JSON.parse(Buffer.from(access_token.split(".")[1], "base64url").toString());
  expect(amr.map(({ method }: { method: string }) => method)).toEqual(["password"]);
}

/** Makes the invite to this address 61 minutes old. Only the database can do that. */
export function ageInvite(email: string) {
  const sql = `update auth.users set confirmation_sent_at = now() - interval '61 minutes' where email = '${email}'`;
  const done = execFileSync("docker", ["exec", "supabase_db_payledge", "psql", "-U", "postgres", "-c", sql], { encoding: "utf8" });
  expect(done.trim()).toBe("UPDATE 1");
}
