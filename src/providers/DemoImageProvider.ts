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
      ctx.fillStyle = "#ffffff88";
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.arc(
          (i * 317) % width,
          (i * 233) % height,
          45 + i * 10,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      const text = (
        value: string,
        y: number,
        size: number,
        color: string,
        bold = false,
      ) => {
        ctx.fillStyle = color;
        ctx.textAlign = "center";
        ctx.font = `${bold ? "700" : "400"} ${size}px Arial`;
        const lines = value.split("\n");
        lines.forEach((line, i) =>
          ctx.fillText(line, width / 2, y + i * size * 1.4, width - 120),
        );
      };
      text("HÓA THÂN NGHỀ NGHIỆP", 85, 25, "#3454a2", true);
      text("Ước mơ hôm nay, tương lai ngày mai", 130, 24, "#65718b");
      const photoSize = Math.min(760, height - 620);
      const photoY = 185;
      ctx.save();
      ctx.shadowColor = "#273b5c25";
      ctx.shadowBlur = 35;
      ctx.fillStyle = "white";
      ctx.beginPath();
      ctx.roundRect(
        (width - photoSize) / 2 - 18,
        photoY - 18,
        photoSize + 36,
        photoSize + 36,
        30,
      );
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.roundRect((width - photoSize) / 2, photoY, photoSize, photoSize, 18);
      ctx.clip();
      ctx.drawImage(
        await cropImage(input.image, input.crop),
        (width - photoSize) / 2,
        photoY,
        photoSize,
        photoSize,
      );
      ctx.restore();
      const y = photoY + photoSize + 80;
      text(input.studentName || "Nhà khám phá nhỏ", y, 35, "#52617b");
      text(
        `${career?.icon || "✨"} ${input.career}`,
        y + 75,
        59,
        "#2346a0",
        true,
      );
      text(`${input.style} • ${input.age}`, y + 135, 25, "#596982");
      if (input.background)
        text(`Bối cảnh: ${input.background}`, y + 182, 24, "#596982");
      if (input.instructions)
        text(`Ghi chú: ${input.instructions}`, y + 223, 23, "#596982");
      ctx.fillStyle = "#ffffffbb";
      ctx.fillRect(0, height - 100, width, 100);
      text("Ảnh demo – chưa kết nối AI", height - 58, 29, "#2346a0", true);
      text(
        "Ảnh demo – chưa tạo bằng AI · Giữ nguyên ảnh gốc học sinh",
        height - 22,
        20,
        "#65718b",
      );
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
