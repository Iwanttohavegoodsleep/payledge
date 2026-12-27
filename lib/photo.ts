const longSide = 1600;

/** The size of a photo that is at most 1600 px on the long side. */
export function fit(width: number, height: number) {
  const scale = Math.min(1, longSide / Math.max(width, height));
  return [width, height].map((side) => Math.max(1, Math.round(side * scale))) as [number, number];
}

/**
 * Makes a small JPEG of a photo, in the browser. Throws if the browser can't open the file.
 * The picture is drawn again, so the place, time and phone model stored in the file are left out.
 */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  try {
    // An image element turns the photo upright by itself, from the rotation stored in the file.
    const image = new Image();
    image.src = url;
    await image.decode();
    // Some drawings open without a size. They would become a blank photo.
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("No size");
    [canvas.width, canvas.height] = fit(image.naturalWidth, image.naturalHeight);
    const draw = canvas.getContext("2d");
    if (!draw) throw new Error("No canvas");
    // JPEG has no see-through parts. Without this they become black.
    draw.fillStyle = "white";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.imageSmoothingQuality = "high";
    draw.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No JPEG"))), "image/jpeg", 0.8),
    );
  } finally {
    URL.revokeObjectURL(url);
    // iPhones keep the memory of a canvas for a while, unless it is empty.
    canvas.width = canvas.height = 0;
  }
}
