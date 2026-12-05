import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "./app.mjs";
import { readConfig } from "./config.mjs";
import { buildCareerPrompt } from "./gemini.mjs";

const config = {
  apiKey: "test-only-not-a-real-key",
  model: "gemini-nano-banana-2.1",
  imageSize: "1K",
  timeoutMs: 1000,
  maxPerDay: 100,
};
let png;
beforeAll(async () => {
  png = await sharp({
    create: { width: 100, height: 125, channels: 3, background: "#3159d9" },
  })
    .png()
    .toBuffer();
});
const send = (app, career = "Bác sĩ", bytes = png) =>
  request(app)
    .post("/api/generate-career-image")
    .field("career", career)
    .field("ratio", "4:5")
    .attach("image", bytes, {
      filename: "photo.png",
      contentType: "image/png",
    });

describe("Máy chủ AI — không gọi Google thật", () => {
  it("Mặc định đúng mô hình, kích thước và cấu hình, không lấy khóa từ frontend", () => {
    expect(readConfig({})).toMatchObject({
      apiKey: "",
      model: "gemini-nano-banana-2.1",
      imageSize: "1K",
      host: "127.0.0.1",
      port: 3001,
    });
    expect(() => readConfig({ API_PORT: "abc" })).toThrow();
    expect(() => readConfig({ GEMINI_IMAGE_SIZE: "8K" })).toThrow();
  });
  it("Thiếu key: không gọi provider và health không lộ bí mật", async () => {
    const generate = vi.fn();
    const app = createApp({ ...config, apiKey: "" }, { generate });
    const health = await request(app).get("/api/health");
    expect(health.body).toEqual({
      ready: false,
      model: config.model,
      imageSize: "1K",
    });
    const res = await send(app);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("MISSING_API_KEY");
    expect(generate).not.toHaveBeenCalled();
    expect(res.headers["cache-control"]).toBe("no-store");
  });
  it("Gửi ảnh + nghề, bỏ metadata và trả PNG thật, kể cả Google trả JPEG", async () => {
    const jpeg = await sharp(png).jpeg().toBuffer();
    const generate = vi.fn().mockResolvedValue(jpeg);
    const app = createApp(config, { generate });
    const res = await send(app);
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("image/png");
    expect(res.body.subarray(1, 4).toString()).toBe("PNG");
    expect(generate.mock.calls[0][0]).toMatchObject({
      career: "Bác sĩ",
      ratio: "4:5",
      mimeType: "image/png",
    });
    const metadata = await sharp(generate.mock.calls[0][0].image).metadata();
    expect(metadata.format).toBe("png");
    expect(metadata.exif).toBeUndefined();
    expect((await request(app).get("/api/health")).text).not.toContain(
      config.apiKey,
    );
    expect((await request(app).get("/.env")).status).toBe(404);
  });
  it("Chặn ảnh hỏng, sai định dạng, quá dung lượng và dữ liệu nghề thiếu", async () => {
    const generate = vi.fn();
    const app = createApp(config, { generate });
    expect(
      (await send(app, "Bác sĩ", Buffer.from("corrupt"))).body.error.code,
    ).toBe("INVALID_IMAGE");
    expect((await send(app, "")).body.error.code).toBe("INVALID_CAREER");
    const wrong = await request(app)
      .post("/api/generate-career-image")
      .field("career", "Bác sĩ")
      .attach("image", png, {
        filename: "photo.gif",
        contentType: "image/gif",
      });
    expect(wrong.status).toBe(400);
    expect(
      (await send(app, "Bác sĩ", Buffer.alloc(10 * 1024 * 1024 + 1))).status,
    ).toBe(413);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Chặn nguồn khác trước khi gọi Google", async () => {
    const generate = vi.fn();
    const res = await request(createApp(config, { generate }))
      .post("/api/generate-career-image")
      .set("Origin", "https://another-origin.example");
    expect(res.status).toBe(403);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Giới hạn mỗi ngày, không tính yêu cầu thiếu dữ liệu; đặt lại ngày mới", async () => {
    let time = new Date("2026-12-05T12:00:00Z");
    const generate = vi.fn().mockResolvedValue(png);
    const app = createApp(
      { ...config, maxPerDay: 1 },
      { generate, now: () => time },
    );
    expect((await send(app, "")).status).toBe(400);
    expect((await send(app)).status).toBe(200);
    expect((await send(app)).body.error.code).toBe("DAILY_LIMIT_REACHED");
    expect(generate).toHaveBeenCalledTimes(1);
    time = new Date("2026-12-06T12:00:00Z");
    expect((await send(app)).status).toBe(200);
  });
  it("Không tạo đồng thời và giải phóng lượt sau hoàn thành", async () => {
    let finish;
    let entered;
    const started = new Promise((resolve) => {
      entered = resolve;
    });
    const generate = vi.fn(() => {
      entered();
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const app = createApp(config, { generate });
    const first = send(app).then((res) => res);
    await started;
    expect((await send(app)).body.error.code).toBe("SERVER_BUSY");
    finish(png);
    expect((await first).status).toBe(200);
    generate.mockResolvedValue(png);
    expect((await send(app)).status).toBe(200);
  });
  it.each([
    [401, "GEMINI_ACCESS_DENIED"],
    [403, "GEMINI_ACCESS_DENIED"],
    [429, "GEMINI_QUOTA_EXCEEDED"],
    [404, "GEMINI_MODEL_UNAVAILABLE"],
    [400, "GEMINI_REQUEST_REJECTED"],
    [500, "GEMINI_UNAVAILABLE"],
  ])(
    "Lỗi Google %i không lộ nội dung ảnh/khóa và không thử lại",
    async (status, code) => {
      const generate = vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error(`secret ${config.apiKey}`), { status }),
        );
      const res = await send(createApp(config, { generate }));
      expect(res.body.error.code).toBe(code);
      expect(res.text).not.toContain(config.apiKey);
      expect(generate).toHaveBeenCalledTimes(1);
    },
  );
  it("Không có ảnh hoặc kết quả sai định dạng trả lỗi rõ ràng", async () => {
    const noImage = vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("no image"), { code: "NO_IMAGE_RETURNED" }),
      );
    expect(
      (await send(createApp(config, { generate: noImage }))).body.error.code,
    ).toBe("NO_IMAGE_RETURNED");
    expect(
      (
        await send(
          createApp(config, { generate: async () => Buffer.from("invalid") }),
        )
      ).body.error.code,
    ).toBe("INVALID_AI_IMAGE");
  });
  it("Hướng dẫn giữ nét mặt, độ tuổi hiện tại, thay đúng trang phục/bối cảnh và không chữ", () => {
    const prompt = buildCareerPrompt("Bác sĩ");
    expect(prompt).toContain("khuôn mặt");
    expect(prompt).toContain("độ tuổi hiện tại");
    expect(prompt).toContain("áo blouse trắng");
    expect(prompt).toContain("Không thêm chữ");
    expect(buildCareerPrompt("Nghề tự chọn")).toContain('"Nghề tự chọn"');
  });
});
