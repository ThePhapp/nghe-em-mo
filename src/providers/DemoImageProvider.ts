import type {
  CareerImageInput,
  GenerationResult,
  ImageProvider,
} from "../types";
import { careers } from "../careers";
import { cropImage, toBlob } from "../image";
export class DemoImageProvider implements ImageProvider {
  async generate(input: CareerImageInput): Promise<GenerationResult> {
    try {
      const width = 1080;
      const height =
        input.ratio === "1:1" ? 1080 : input.ratio === "4:5" ? 1350 : 1920;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Trình duyệt không hỗ trợ Canvas.");
      const career = careers.find((c) => c.name === input.career);
      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, career?.color || "#e6edff");
      bg.addColorStop(1, "#fff9e7");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
      const photo = await cropImage(input.image, input.crop, width);
      // Phủ kín khung, giữ đúng tỉ lệ ảnh; chỉ giữ viền màu theo nghề, không vẽ chữ.
      const scale = Math.max(width / photo.width, height / photo.height);
      const sourceWidth = width / scale;
      const sourceHeight = height / scale;
      ctx.drawImage(
        photo,
        (photo.width - sourceWidth) / 2,
        (photo.height - sourceHeight) / 2,
        sourceWidth,
        sourceHeight,
        0,
        0,
        width,
        height,
      );
      ctx.strokeStyle = bg;
      ctx.lineWidth = 16;
      ctx.strokeRect(0, 0, width, height);
      return { ok: true, blob: await toBlob(canvas) };
    } catch (error) {
      return {
        ok: false,
        error: {
          code: "DEMO_GENERATION_FAILED",
          message:
            error instanceof Error
              ? error.message
              : "Không thể tạo ảnh. Vui lòng thử lại.",
        },
      };
    }
  }
}
