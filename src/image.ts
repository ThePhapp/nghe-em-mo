import type { Crop } from "./types";
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error("Không đọc được ảnh. Vui lòng chọn một ảnh khác."));
    img.src = src;
  });
}
export function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("Không thể xuất ảnh. Vui lòng thử lại.")),
      "image/png",
    ),
  );
}
export async function cropImage(src: string, crop: Crop, size = 800) {
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas.");
  ctx.fillStyle = "#f0f3fa";
  ctx.fillRect(0, 0, size, size);
  ctx.translate(size / 2, size / 2);
  const turn = crop.rotation % 180 !== 0;
  const w = turn ? img.height : img.width;
  const h = turn ? img.width : img.height;
  const scale = Math.max(size / w, size / h) * crop.zoom;
  ctx.translate(
    (crop.x * (w * scale - size)) / 2,
    (crop.y * (h * scale - size)) / 2,
  );
  ctx.rotate((crop.rotation * Math.PI) / 180);
  ctx.drawImage(
    img,
    (-img.width * scale) / 2,
    (-img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
  return canvas;
}
export async function readPhoto(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
    throw new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
  if (file.size > 10 * 1024 * 1024)
    throw new Error("Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.");
  const url = URL.createObjectURL(file);
  try {
    await loadImage(url);
    return url;
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}
export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
