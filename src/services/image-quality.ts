import { loadImage } from "../image";
export interface PhotoQuality {
  warnings: string[];
  faceCount?: number;
}
let detector:
  Promise<import("@mediapipe/tasks-vision").FaceDetector> | undefined;
async function getDetector() {
  detector ??= (async () => {
    const { FaceDetector, FilesetResolver } =
      await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks("/vision/wasm");
    return FaceDetector.createFromOptions(files, {
      baseOptions: {
        modelAssetPath: "/vision/face_detector.tflite",
        delegate: "CPU",
      },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.5,
    });
  })().catch((error) => {
    detector = undefined;
    throw error;
  });
  return detector;
}
export async function inspectPhoto(src: string): Promise<PhotoQuality> {
  const image = await loadImage(src);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 512 / Math.max(image.width, image.height));
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = ctx.getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const gray = new Float32Array(width * height);
  let brightness = 0;
  for (let i = 0; i < gray.length; i++) {
    gray[i] =
      0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
    brightness += gray[i];
  }
  let sum = 0,
    sum2 = 0,
    n = 0;
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const lap =
        gray[i - 1] +
        gray[i + 1] +
        gray[i - width] +
        gray[i + width] -
        4 * gray[i];
      sum += lap;
      sum2 += lap * lap;
      n++;
    }
  const warnings: string[] = [];
  if (brightness / gray.length < 55)
    warnings.push("Ảnh có thể thiếu sáng. Hãy chụp ở nơi sáng hơn.");
  if (n && sum2 / n - (sum / n) ** 2 < 35)
    warnings.push(
      "Ảnh có thể bị mờ hoặc ít chi tiết. Ưu tiên ảnh rõ khuôn mặt.",
    );
  let faceCount: number | undefined;
  try {
    faceCount = (await getDetector()).detect(canvas).detections.length;
    if (faceCount === 0)
      warnings.push(
        "Chưa phát hiện khuôn mặt rõ ràng. Hãy dùng ảnh một người, nhìn rõ mặt.",
      );
    if (faceCount > 1)
      warnings.push("Ảnh có nhiều khuôn mặt. Hãy cắt để chỉ còn một học sinh.");
  } catch {
    warnings.push(
      "Chưa kiểm tra được khuôn mặt tự động. Vui lòng tự kiểm tra ảnh một người, rõ mặt.",
    );
  }
  canvas.width = canvas.height = 0; // Không giữ pixel, vị trí khuôn mặt hoặc dữ liệu nhận dạng.
  return { warnings, faceCount };
}
