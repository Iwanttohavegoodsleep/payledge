import type { Page } from "@playwright/test";

/** Rotation 6 ("turn right to see it upright") and a made-up place, the way phones write them in a JPEG. */
function exif() {
  const tiff = Buffer.alloc(92);
  tiff.write("II*\0", 0, "latin1");
  tiff.writeUInt32LE(8, 4);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16LE(tag, at);
    tiff.writeUInt16LE(type, at + 2);
    tiff.writeUInt32LE(count, at + 4);
    tiff.writeUInt32LE(value, at + 8);
  };
  tiff.writeUInt16LE(2, 8);
  entry(10, 0x0112, 3, 1, 6); // rotation
  entry(22, 0x8825, 4, 1, 38); // where the place starts
  tiff.writeUInt16LE(2, 38);
  entry(40, 1, 2, 2, "N".charCodeAt(0));
  entry(52, 2, 5, 3, 68); // latitude: 12 degrees, 34 minutes, 56 seconds
  [12, 1, 34, 1, 56, 1].forEach((number, index) => tiff.writeUInt32LE(number, 68 + index * 4));
  const body = Buffer.concat([Buffer.from("Exif\0\0", "latin1"), tiff]);
  const head = Buffer.from([0xff, 0xe1, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
}

/** The kinds of blocks in a JPEG, up to the picture itself. 0xe1 holds the rotation and the place. */
export function jpegBlocks(jpeg: Buffer) {
  const kinds: number[] = [];
  for (let at = 2; jpeg[at] === 0xff && jpeg[at + 1] !== 0xda; at += 2 + jpeg.readUInt16BE(at + 2)) kinds.push(jpeg[at + 1]);
  return kinds;
}

/**
 * A made-up receipt on a phone, photographed upright at 12 megapixels with camera noise, about 10 MB.
 * Like a phone does, it is stored on its side. The top left corner is red.
 */
export async function bigPhoto(page: Page) {
  const base64 = await page.evaluate(async () => {
    const upright = new OffscreenCanvas(3000, 4000);
    const draw = upright.getContext("2d")!;
    // A table with a rough pattern, because a plain one would shrink far better than a real photo.
    let seed = 1;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let x = 0; x < 3000; x += 10) {
      for (let y = 0; y < 4000; y += 10) {
        draw.fillStyle = `hsl(35 9% ${40 + random() * 20}%)`;
        draw.fillRect(x, y, 10, 10);
      }
    }
    draw.fillStyle = "#ffffff";
    draw.fillRect(600, 500, 1800, 3000);
    draw.fillStyle = "#222222";
    draw.textAlign = "center";
    for (const [text, size, y] of [
      ["Sent to JU•• D.", 80, 900],
      ["₱480.00", 190, 1200],
      ["Ref. No. 5021 884 173 206", 64, 1600],
      ["Dec 27, 2026 2:13 PM", 56, 1800],
      ["Made-up receipt for tests, 0O 1l 5S 8B", 44, 2000],
    ] as const) {
      draw.font = `${size}px sans-serif`;
      draw.fillText(text, 1500, y);
    }
    const picture = draw.getImageData(0, 0, 3000, 4000);
    for (let at = 0; at < picture.data.length; at += 4) {
      for (let colour = 0; colour < 3; colour++) picture.data[at + colour] += random() * 41 - 20;
    }
    draw.putImageData(picture, 0, 0);
    draw.fillStyle = "#ff0000";
    draw.fillRect(0, 0, 400, 400);

    const stored = new OffscreenCanvas(4000, 3000);
    const turn = stored.getContext("2d")!;
    turn.translate(0, 3000);
    turn.rotate(-Math.PI / 2);
    turn.drawImage(upright, 0, 0);
    const blob = await stored.convertToBlob({ type: "image/jpeg", quality: 0.99 });
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve((reader.result as string).split(",")[1]);
      reader.readAsDataURL(blob);
    });
  });
  const jpeg = Buffer.from(base64, "base64");
  return Buffer.concat([jpeg.subarray(0, 2), exif(), jpeg.subarray(2)]);
}

/** A picture of one colour. "transparent" gives an empty PNG. */
export async function plainPicture(page: Page, width: number, height: number, colour: string) {
  const base64 = await page.evaluate(
    ([width, height, colour]) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const draw = canvas.getContext("2d")!;
      draw.fillStyle = colour;
      draw.fillRect(0, 0, width, height);
      return canvas.toDataURL("image/png").split(",")[1];
    },
    [width, height, colour] as const,
  );
  return Buffer.from(base64, "base64");
}
