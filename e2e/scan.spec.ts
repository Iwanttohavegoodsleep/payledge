import { expect, test, type Page } from "@playwright/test";
import { alert, heading, join, signInNew } from "./helpers";
import { bigPhoto, jpegBlocks, plainPicture } from "./photos";

const preview = (page: Page) => page.getByRole("img", { name: "Your receipt photo" });
const png = (buffer: Buffer) => ({ name: "screenshot.png", mimeType: "image/png", buffer });

async function openScan(page: Page, role = "cashier") {
  await signInNew(page, (id) => join(id, true, role));
  await page.goto("/scan");
  await expect(heading(page, "Scan a receipt")).toBeVisible();
}

async function pick(page: Page, button: string, file: { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button, exact: true }).click();
  await (await chooser).setFiles(file);
}

/** The shrunk photo: the file, its size on screen, and the colour of some points in it. */
async function readPreview(page: Page, points: [number, number][] = []) {
  await expect(preview(page)).toBeVisible();
  const { base64, ...rest } = await preview(page).evaluate(async (image: HTMLImageElement, points) => {
    await image.decode();
    const blob = await (await fetch(image.src)).blob();
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const draw = canvas.getContext("2d")!;
    draw.drawImage(image, 0, 0);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (const byte of bytes) text += String.fromCharCode(byte);
    return {
      type: blob.type,
      width: image.naturalWidth,
      height: image.naturalHeight,
      colours: points.map(([x, y]) => [...draw.getImageData(x, y, 1, 1).data.slice(0, 3)]),
      base64: btoa(text),
    };
  }, points);
  return { ...rest, file: Buffer.from(base64, "base64") };
}

test("a 10 MB photo gets small, stays upright and loses its place", async ({ page }, info) => {
  await openScan(page);
  const photo = await bigPhoto(page);
  expect(photo.length).toBeGreaterThan(9_000_000);
  expect(jpegBlocks(photo)).toContain(0xe1);

  await pick(page, "Take photo", { name: "photo.jpg", mimeType: "image/jpeg", buffer: photo });
  const small = await readPreview(page, [[20, 20], [1180, 20], [20, 1580]]);
  await info.attach("small.jpg", { body: small.file, contentType: "image/jpeg" });
  expect([small.type, small.width, small.height]).toEqual(["image/jpeg", 1200, 1600]);
  expect(small.file.length).toBeGreaterThan(100_000);
  expect(small.file.length).toBeLessThan(400_000);
  // 0xdb is in every JPEG, so this also shows that the blocks were read.
  expect(jpegBlocks(small.file)).toContain(0xdb);
  expect(jpegBlocks(small.file)).not.toContain(0xe1);
  // Only the top left corner is red, so the photo is upright and not mirrored.
  expect(small.colours.map(([red, green]) => red - green > 150)).toEqual([true, false, false]);
  expect(await page.evaluate(() => document.body.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("Take photo opens the back camera, and Choose from gallery does not", async ({ page }) => {
  await openScan(page);
  for (const [button, camera] of [["Take photo", "environment"], ["Choose from gallery", null]] as const) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: button }).click();
    const input = (await chooser).element();
    expect(await input.getAttribute("capture")).toBe(camera);
    expect(await input.getAttribute("accept")).toBe("image/*");
  }
});

test("a photo can be taken again, also with the same file", async ({ page }) => {
  await openScan(page, "owner");
  const red = png(await plainPicture(page, 300, 600, "#ff0000"));
  await pick(page, "Choose from gallery", red);
  // A small picture is not made bigger.
  const first = await readPreview(page, [[150, 300]]);
  expect([first.type, first.width, first.height]).toEqual(["image/jpeg", 300, 600]);
  expect(first.colours[0][0]).toBeGreaterThan(240);

  await pick(page, "Take it again", png(await plainPicture(page, 300, 600, "#0000ff")));
  await expect(async () => {
    expect((await readPreview(page, [[150, 300]])).colours[0][2]).toBeGreaterThan(240);
  }).toPass({ timeout: 5000 });

  const before = await preview(page).getAttribute("src");
  const closed = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose from gallery" }).click();
  await (await closed).setFiles([]);
  await expect(preview(page)).toHaveAttribute("src", before!);
  await pick(page, "Choose from gallery", red);
  await expect(preview(page)).not.toHaveAttribute("src", before!);
  const again = await preview(page).getAttribute("src");
  await pick(page, "Choose from gallery", red);
  await expect(preview(page)).not.toHaveAttribute("src", again!);
  // A browser stays silent when the same file is chosen twice, unless the field is empty. Playwright doesn't, so look.
  const fields = page.locator('input[type="file"]');
  expect(await fields.evaluateAll((all: HTMLInputElement[]) => all.map(({ value }) => value))).toEqual(["", ""]);
});

test("a slow photo does not replace one that was chosen after it", async ({ page }) => {
  await openScan(page);
  const small = png(await plainPicture(page, 300, 600, "#ff0000"));
  // Holds the first picture back until the second one is on the screen.
  await page.evaluate(() => {
    const decode = HTMLImageElement.prototype.decode;
    const gate = new Promise<void>((open) => Object.assign(window, { open, made: 0 }));
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, ...rest) {
      toBlob.call(this, (blob) => {
        done(blob);
        // Later than the page's own work on this photo.
        setTimeout(() => (window as unknown as { made: number }).made++, 100);
      }, ...rest);
    };
    HTMLImageElement.prototype.decode = async function () {
      HTMLImageElement.prototype.decode = decode;
      await gate;
      return decode.call(this);
    };
  });
  await pick(page, "Choose from gallery", png(await plainPicture(page, 200, 200, "#0000ff")));
  await expect(page.locator("main").getByRole("status")).toHaveText("Getting the photo ready");
  await pick(page, "Choose from gallery", small);
  await expect(preview(page)).toBeVisible();
  await page.evaluate(() => (window as unknown as { open: () => void }).open());
  await page.waitForFunction(() => (window as unknown as { made: number }).made === 2);
  expect((await readPreview(page)).width).toBe(300);
});

test("a screen reader hears that the photo is ready", async ({ page }) => {
  await openScan(page);
  // It only reads changes in a place that was already on the page.
  const status = page.locator("main").getByRole("status");
  await expect(status).toHaveText("");
  await status.evaluate((element) => element.setAttribute("data-same", ""));
  await pick(page, "Choose from gallery", png(await plainPicture(page, 300, 600, "#ff0000")));
  await expect(status).toHaveText("The photo is ready");
  await expect(status).toHaveAttribute("data-same", "");
});

test("the see-through part of a picture becomes white, not black", async ({ page }) => {
  await openScan(page);
  await pick(page, "Choose from gallery", png(await plainPicture(page, 50, 50, "transparent")));
  expect((await readPreview(page, [[25, 25]])).colours[0]).toEqual([255, 255, 255]);
});

test("a file that is not a picture gets a clear message, and the next one works", async ({ page }) => {
  await openScan(page);
  const good = png(await plainPicture(page, 300, 600, "#ff0000"));
  for (const bad of [
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("not a picture") },
    { name: "renamed.jpg", mimeType: "image/jpeg", buffer: Buffer.from("%PDF-1.7 not a picture") },
    { name: "empty.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(0) },
    // Opens as a picture, but there is nothing to see.
    { name: "nothing.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0"/>') },
  ]) {
    await pick(page, "Choose from gallery", bad);
    await expect(alert(page)).toHaveText("That file can't be opened as a photo. Take a photo, or choose a screenshot.");
    await expect(preview(page)).toHaveCount(0);
    await pick(page, "Choose from gallery", good);
    await expect(preview(page)).toBeVisible();
    await expect(alert(page)).toHaveCount(0);
  }
});

test("leaving the page removes the photo", async ({ page }) => {
  await openScan(page);
  await pick(page, "Choose from gallery", png(await plainPicture(page, 300, 600, "#ff0000")));
  const src = (await preview(page).getAttribute("src"))!;
  await page.getByRole("link", { name: "Back" }).click();
  await expect(heading(page, "Made-up Store")).toBeVisible();
  // Next.js keeps the page hidden, so look in the whole document and in the browser's memory.
  await expect(page.locator(`img[src="${src}"]`)).toHaveCount(0);
  expect(await page.evaluate((src) => fetch(src).then(() => "still there", () => "gone"), src)).toBe("gone");
  await page.goBack();
  await expect(heading(page, "Scan a receipt")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take photo" })).toBeVisible();
  await expect(preview(page)).toHaveCount(0);
});

test("scan needs a store", async ({ page }) => {
  await page.goto("/scan");
  await expect(page).toHaveURL("/sign-in");
  await signInNew(page);
  await page.goto("/scan");
  await expect(page).toHaveURL("/setup");
});
