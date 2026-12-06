import { mkdir, readdir, copyFile, access, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const target = new URL("../public/vision/", import.meta.url);
await mkdir(new URL("wasm/", target), { recursive: true });
const source = new URL(
  "../node_modules/@mediapipe/tasks-vision/wasm/",
  import.meta.url,
);
for (const name of await readdir(source))
  if (/\.(wasm|js)$/.test(name))
    await copyFile(new URL(name, source), new URL("wasm/" + name, target));
const model = new URL("face_detector.tflite", target);
try {
  await access(model);
} catch {
  const response = await fetch(
    "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/latest/blaze_face_short_range.tflite",
  );
  if (!response.ok)
    throw new Error(
      "Không tải được model kiểm tra khuôn mặt. Chạy lại npm run prepare:vision khi có mạng.",
    );
  await writeFile(model, Buffer.from(await response.arrayBuffer()));
}
console.log("Đã chuẩn bị MediaPipe tự lưu trữ tại " + fileURLToPath(target));
