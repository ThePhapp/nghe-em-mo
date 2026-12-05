import type {
  CareerImageInput,
  GenerationResult,
  ImageProvider,
} from "../types";
import { cropImage, toBlob } from "../image";

/** Chỉ gọi máy chủ cùng nguồn. API key và SDK Google không nằm trong frontend. */
export class ApiImageProvider implements ImageProvider {
  async generate(input: CareerImageInput): Promise<GenerationResult> {
    try {
      const edited =
        input.crop.zoom !== 1 ||
        input.crop.rotation !== 0 ||
        input.crop.x !== 0 ||
        input.crop.y !== 0;
      // Giữ đầy đủ khuôn mặt và cơ thể từ ảnh gốc trừ khi giáo viên chủ động cắt ảnh.
      const photo = edited
        ? await toBlob(await cropImage(input.image, input.crop, 1200))
        : await (await fetch(input.image)).blob();
      const form = new FormData();
      form.append("image", photo, "anh-tham-chieu.png");
      form.append("career", input.career.trim());
      form.append("ratio", input.ratio);
      const response = await fetch("/api/generate-career-image", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(210000),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        return {
          ok: false,
          error: {
            code: data?.error?.code || "API_REQUEST_FAILED",
            message:
              data?.error?.message ||
              "Không kết nối được máy chủ AI. Hãy chạy npm run dev rồi thử lại.",
          },
        };
      }
      if (!response.headers.get("content-type")?.startsWith("image/png"))
        return {
          ok: false,
          error: {
            code: "INVALID_RESPONSE",
            message: "Máy chủ chưa trả về ảnh PNG hợp lệ.",
          },
        };
      return { ok: true, blob: await response.blob() };
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        ["TimeoutError", "AbortError"].includes(error.name);
      return {
        ok: false,
        error: {
          code: timedOut ? "REQUEST_TIMEOUT" : "API_CONNECTION_FAILED",
          message: timedOut
            ? "Yêu cầu tạo ảnh đã hết thời gian chờ. Google có thể vẫn xử lý và tính phí; ứng dụng không tự động gửi lại."
            : "Không kết nối được máy chủ AI. Hãy kiểm tra mạng và chạy npm run dev.",
        },
      };
    }
  }
}
