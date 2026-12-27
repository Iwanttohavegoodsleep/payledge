import { expect, test } from "@playwright/test";

for (const [path, heading] of [
  ["/", "Sign in"],
  ["/sign-up", "Create an account"],
  ["/forgot-password", "Forgot your password?"],
  ["/new-password", "Sign in"],
  ["/auth/confirm", "This link is not complete"],
]) {
  test(`${path} opens signed out, fits the screen and has no errors`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });

    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1, name: heading, exact: true })).toBeVisible();
    // The page cuts off what is too wide, so only the body still knows its real width.
    const tooWide = await page.evaluate(() => document.body.scrollWidth - window.innerWidth);
    expect(tooWide).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
