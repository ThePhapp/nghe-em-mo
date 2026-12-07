import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.mjs";
import { readConfig } from "./config.mjs";
import { buildPrompt, resolveCareer } from "./prompt-builder.mjs";
import careers from "../shared/careers.json" with { type: "json" };
const config = {
  ...readConfig({}),
  provider: "wavespeed",
  apiKey: "test-only-secret",
  timeoutMs: 1000,
  teacherAccessCode: "test-teacher-code-only",
};
let png;
beforeAll(async () => {
  png = await sharp({
    create: { width: 100, height: 125, channels: 3, background: "#3159d9" },
  })
    .png()
    .toBuffer();
});
const tokens = new WeakMap();
async function accessToken(app) {
  if (!tokens.has(app)) {
    const response = await request(app)
      .post("/api/teacher/login")
      .send({ code: config.teacherAccessCode });
    expect(response.status).toBe(200);
    tokens.set(app, response.body.token);
  }
  return tokens.get(app);
}
const send = async (
  app,
  {
    career = "doctor",
    image = png,
    token = randomUUID(),
    origin,
    mode = "standard",
  } = {},
) => {
  const pending = request(app)
    .post("/api/generate-career-image")
    .auth(await accessToken(app), { type: "bearer" })
    .field("careerId", career)
    .field("mode", mode)
    .field("requestToken", token)
    .attach("image", image, {
      filename: "photo.png",
      contentType: "image/png",
    });
  if (origin) pending.set("Origin", origin).set("Sec-Fetch-Site", "cross-site");
  return pending;
};
describe("Backend WaveSpeed và Mock — không gọi dịch vụ thật", () => {
  it("Fast returns the actual model/price; invalid mode cannot call AI", async () => {
    const generate = vi.fn().mockResolvedValue(png);
    const app = createApp(config, { generate });
    const response = await send(app, { mode: "fast" });
    expect(response.status).toBe(200);
    expect(
      JSON.parse(decodeURIComponent(response.headers["x-generation-metadata"])),
    ).toMatchObject({
      model: "wavespeed-ai/qwen-image/edit-2511",
      mode: "fast",
      estimatedCostUsd: 0.02,
    });
    expect(generate.mock.calls[0][0].mode).toBe("fast");
    expect((await send(app, { mode: "__proto__" })).body.error.code).toBe(
      "INVALID_MODE",
    );
    expect((await send(app, { mode: "quality" })).body.error.code).toBe(
      "INVALID_MODE",
    );
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it("Ping công khai hoạt động khi thiếu API key, không gọi AI hoặc tạo phiên", async () => {
    const generate = vi.fn();
    const app = createApp({ ...config, apiKey: "" }, { generate });
    for (const origin of [undefined, "https://console.cron-job.org"]) {
      const pending = request(app).get("/api/ping");
      if (origin) pending.set("Origin", origin);
      const res = await pending;
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ ok: true, status: "ok" });
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.headers["access-control-allow-origin"]).toBe("*");
      expect(res.text).not.toContain(config.apiKey);
    }
    expect((await request(app).head("/api/ping")).status).toBe(200);
    expect(generate).not.toHaveBeenCalled();
    expect(app.locals.generationRecords).toEqual([]);
  });
  it("Dùng PORT và bind 0.0.0.0 trên Render; giới hạn origin chính xác", () => {
    expect(
      readConfig({
        NODE_ENV: "production",
        PORT: "10000",
        API_PORT: "3001",
        ALLOWED_ORIGINS:
          "https://classroom.vercel.app, https://classroom.example/",
      }),
    ).toMatchObject({
      host: "0.0.0.0",
      port: 10000,
      allowedOrigins: [
        "https://classroom.vercel.app",
        "https://classroom.example",
      ],
    });
    expect(() =>
      readConfig({ ALLOWED_ORIGINS: "https://*.vercel.app" }),
    ).toThrow();
    expect(() =>
      readConfig({ ALLOWED_ORIGINS: "https://classroom.vercel.app/api" }),
    ).toThrow();
  });
  it("Frontend Vercel được upload cross-site, đọc metadata và polling từ Render", async () => {
    const origin = "https://classroom.vercel.app";
    const generate = vi.fn().mockResolvedValue(png);
    const app = createApp(
      { ...config, allowedOrigins: [origin] },
      { generate },
    );
    const preflight = await request(app)
      .options("/api/generate-career-image")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "Content-Type");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe(origin);
    expect(preflight.headers["access-control-allow-methods"]).toContain("POST");
    const token = randomUUID();
    const res = await send(app, { token, origin });
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(res.headers["access-control-expose-headers"]).toContain(
      "X-Generation-Metadata",
    );
    expect(res.headers.vary).toContain("Origin");
    expect(
      (
        await request(app)
          .get("/api/generation-status/" + token)
          .auth(await accessToken(app), { type: "bearer" })
          .set("Origin", origin)
      ).body.phase,
    ).toBe("done");
    expect(
      (await request(app).get("/api/health").set("Origin", origin)).status,
    ).toBe(200);
  });
  it("Từ chối origin giả và vẫn trả CORS cho lỗi API của origin hợp lệ", async () => {
    const origin = "https://classroom.vercel.app";
    const generate = vi.fn();
    const app = createApp(
      { ...config, apiKey: "", allowedOrigins: [origin] },
      { generate },
    );
    expect(
      (
        await request(app)
          .options("/api/generate-career-image")
          .set("Origin", "https://classroom.vercel.app.evil.example")
      ).status,
    ).toBe(403);
    expect(
      (await request(app).get("/api/health").set("Origin", "null")).status,
    ).toBe(403);
    const res = await send(app, { origin });
    expect(res.status).toBe(503);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Mặc định Mock, model chính xác và không nhận khóa frontend", () => {
    expect(readConfig({})).toMatchObject({
      provider: "mock",
      model: "wavespeed-ai/flux-2-pro/edit",
      apiKey: "",
      unitPrice: 0.06,
    });
    expect(() => readConfig({ AI_PROVIDER: "gemini" })).toThrow();
    expect(() => readConfig({ AI_MODEL: "wrong" })).toThrow();
    expect(() => readConfig({ API_PORT: "abc" })).toThrow();
  });
  it("Thiếu key không gọi provider, health không lộ khóa", async () => {
    const generate = vi.fn();
    const app = createApp({ ...config, apiKey: "" }, { generate });
    expect((await request(app).get("/api/health")).body.ready).toBe(false);
    const res = await send(app);
    expect(res.status).toBe(503);
    expect(res.body.error.message).toContain("WAVESPEED_API_KEY");
    expect(generate).not.toHaveBeenCalled();
  });
  it("Trả PNG thật, thời gian thực và đơn giá mỗi ảnh, bỏ EXIF đầu vào", async () => {
    const generate = vi
      .fn()
      .mockResolvedValue(await sharp(png).jpeg().toBuffer());
    const app = createApp(config, { generate });
    const res = await send(app);
    expect(res.status).toBe(200);
    expect(res.body.subarray(1, 4).toString()).toBe("PNG");
    const meta = JSON.parse(
      decodeURIComponent(res.headers["x-generation-metadata"]),
    );
    expect(meta).toMatchObject({ isMock: false, estimatedCostUsd: 0.06 });
    expect(meta.elapsedMs).toBeGreaterThanOrEqual(0);
    const input = generate.mock.calls[0][0];
    expect(input.prompt).toContain("Medical doctor");
    expect(input.prompt).toContain("Do not replace");
    expect((await sharp(input.image).metadata()).exif).toBeUndefined();
    expect((await request(app).get("/api/health")).text).not.toContain(
      config.apiKey,
    );
    expect((await request(app).get("/.env")).status).toBe(404);
  });
  it("Mock miễn phí trả ảnh PNG 1024 và metadata phân biệt", async () => {
    const res = await send(
      createApp({
        ...readConfig({}),
        teacherAccessCode: config.teacherAccessCode,
      }),
    );
    expect(res.status).toBe(200);
    expect((await sharp(res.body).metadata()).width).toBe(1024);
    expect(
      JSON.parse(decodeURIComponent(res.headers["x-generation-metadata"])),
    ).toMatchObject({ isMock: true, estimatedCostUsd: 0 });
  });
  it("Chặn dữ liệu sai, ảnh hỏng hoặc quá lớn trước khi gọi AI", async () => {
    const generate = vi.fn();
    const app = createApp(config, { generate });
    expect((await send(app, { career: "" })).status).toBe(400);
    expect(
      (await send(app, { image: Buffer.from("corrupt") })).body.error.code,
    ).toBe("INVALID_IMAGE");
    expect(
      (await send(app, { image: Buffer.alloc(config.maxImageSize + 1) }))
        .status,
    ).toBe(413);
    expect(
      (
        await request(app)
          .post("/api/generate-career-image")
          .auth(await accessToken(app), { type: "bearer" })
          .attach("image", png, { filename: "x.gif", contentType: "image/gif" })
      ).status,
    ).toBe(400);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Chặn nguồn khác và không lộ lỗi gốc", async () => {
    const generate = vi.fn();
    expect(
      (
        await request(createApp(config, { generate }))
          .post("/api/generate-career-image")
          .set("Origin", "https://other.example")
      ).status,
    ).toBe(403);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Không tạo trùng token đã hoàn thành và không vượt giới hạn ngày", async () => {
    const generate = vi.fn().mockResolvedValue(png);
    const app = createApp({ ...config, maxPerDay: 1 }, { generate });
    const token = randomUUID();
    expect((await send(app, { token })).status).toBe(200);
    expect((await send(app, { token })).body.error.code).toBe(
      "DUPLICATE_REQUEST",
    );
    expect((await send(app)).body.error.code).toBe("DAILY_LIMIT_REACHED");
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it("Polling báo đúng trạng thái; chặn tạo đồng thời", async () => {
    let finish, entered;
    const started = new Promise((r) => {
      entered = r;
    });
    const generate = vi.fn(({ onPhase }) => {
      onPhase("generating");
      entered();
      return new Promise((r) => {
        finish = r;
      });
    });
    const app = createApp(config, { generate });
    const token = randomUUID();
    const first = send(app, { token }).then((r) => r);
    await started;
    expect(
      (
        await request(app)
          .get("/api/generation-status/" + token)
          .auth(await accessToken(app), { type: "bearer" })
      ).body.phase,
    ).toBe("generating");
    expect((await send(app)).body.error.code).toBe("SERVER_BUSY");
    finish(png);
    expect((await first).status).toBe(200);
  });
  it.each([
    [401, "AI_ACCESS_DENIED"],
    [403, "AI_ACCESS_DENIED"],
    [402, "AI_CREDIT_EXHAUSTED"],
    [429, "AI_QUOTA_EXCEEDED"],
    [404, "AI_MODEL_UNAVAILABLE"],
    [500, "AI_UNAVAILABLE"],
  ])("Lỗi %i không retry hoặc lộ bí mật", async (status, code) => {
    const generate = vi
      .fn()
      .mockRejectedValue(Object.assign(new Error(config.apiKey), { status }));
    const res = await send(createApp(config, { generate }));
    expect(res.body.error.code).toBe(code);
    expect(res.text).not.toContain(config.apiKey);
    expect(generate).toHaveBeenCalledTimes(1);
  });
  it("Timeout và kết quả hỏng có lỗi rõ ràng", async () => {
    const generate = ({ signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () =>
          reject(Object.assign(new Error(), { name: "AbortError" })),
        ),
      );
    expect(
      (await send(createApp({ ...config, timeoutMs: 20 }, { generate }))).body
        .error.code,
    ).toBe("AI_TIMEOUT");
    expect(
      (
        await send(
          createApp(config, { generate: async () => Buffer.from("invalid") }),
        )
      ).body.error.code,
    ).toBe("INVALID_AI_IMAGE");
  });
  it("34 nghề có prompt tiếng Anh giữ danh tính và độ tuổi, hỗ trợ nghề tùy chọn", () => {
    expect(careers.length).toBeGreaterThanOrEqual(30);
    for (const career of careers) {
      const prompt = buildPrompt(resolveCareer(career.id));
      expect(prompt).toContain(career.profession);
      expect(prompt).toContain("age");
      expect(prompt).not.toMatch(/\{\{/);
    }
    expect(buildPrompt(resolveCareer("custom", "Nhà bảo tồn"))).toContain(
      "Nhà bảo tồn",
    );
    expect(resolveCareer("custom", "<script>")).toBeNull();
  });
});
