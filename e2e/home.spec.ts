import { expect, test } from "@playwright/test";

test("the home page opens, fits the screen and has no errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "Broken on purpose", exact: true })).toBeVisible();
  // The page cuts off what is too wide, so only the body still knows its real width.
  const tooWide = await page.evaluate(() => document.body.scrollWidth - window.innerWidth);
  expect(tooWide).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});
