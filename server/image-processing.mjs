import sharp from "sharp";
export const MAX_PIXELS = 40_000_000;
export async function prepareImage(buffer) {
  const meta = await sharp(buffer, {
    limitInputPixels: MAX_PIXELS,
    animated: false,
  }).metadata();
  if (!["jpeg", "png", "webp"].includes(meta.format) || (meta.pages || 1) > 1)
    throw new Error("Invalid image");
  return sharp(buffer, { limitInputPixels: MAX_PIXELS })
    .rotate()
    .resize({
      width: 1536,
      height: 1536,
      fit: "inside",
      withoutEnlargement: true,
    })
    .png()
    .toBuffer();
}
export const normalizeResult = (buffer) =>
  sharp(buffer, { limitInputPixels: MAX_PIXELS }).png().toBuffer();
