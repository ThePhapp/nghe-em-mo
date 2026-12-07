import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { createApp } from "./app.mjs";
import { readConfig } from "./config.mjs";

const code = "teacher-test-private-code";
const config = readConfig({ TEACHER_ACCESS_CODE: code, AI_PROVIDER: "mock" });
const login = (app, value = code) =>
  request(app).post("/api/teacher/login").send({ code: value });

describe("Mã giáo viên: kiểm tra thật tại backend, không gọi AI", () => {
  it("Đóng quyền khi thiếu mã; health và ping vẫn công khai, không lộ bí mật", async () => {
    const generate = vi.fn();
    const app = createApp(readConfig({}), { generate });
    expect((await login(app)).body.error.code).toBe(
      "TEACHER_ACCESS_NOT_CONFIGURED",
    );
    expect((await request(app).post("/api/generate-career-image")).status).toBe(
      503,
    );
    expect((await request(app).get("/api/ping")).status).toBe(200);
    expect((await request(app).get("/api/health")).status).toBe(200);
    const secured = createApp(config);
    expect((await request(secured).get("/api/health")).text).not.toContain(
      code,
    );
    expect(generate).not.toHaveBeenCalled();
    expect(() => readConfig({ TEACHER_ACCESS_CODE: "1234" })).toThrow();
    expect(() =>
      readConfig({ TEACHER_ACCESS_CODE: " 123456789012" }),
    ).toThrow();
  });
  it("Chặn thiếu/giả phiên trước khi parse upload, kể cả gọi trực tiếp không Origin", async () => {
    const generate = vi.fn();
    const app = createApp(config, { generate });
    for (const authorization of [undefined, "Bearer " + "a".repeat(64), code]) {
      const pending = request(app)
        .post("/api/generate-career-image")
        .set("Content-Type", "multipart/form-data; boundary=broken")
        .send("invalid upload");
      if (authorization) pending.set("Authorization", authorization);
      const response = await pending;
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe("TEACHER_AUTH_REQUIRED");
    }
    expect(
      (await request(app).get("/api/generation-status/" + randomUUID())).status,
    ).toBe(401);
    expect(generate).not.toHaveBeenCalled();
    expect(app.locals.generationRecords).toEqual([]);
  });
  it("Đăng nhập sai, body lỗi và giới hạn thử sai không tạo phiên", async () => {
    let now = 1000000;
    const app = createApp(config, { authNow: () => now });
    expect((await login(app, {})).status).toBe(401);
    for (let i = 0; i < 9; i++)
      expect((await login(app, "wrong")).status).toBe(401);
    const blocked = await login(app, "wrong");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
    // Spoofed forwarding headers do not reset the network failure count.
    expect(
      (await login(app, "wrong").set("X-Forwarded-For", "203.0.113.10")).status,
    ).toBe(429);
    // Still enforce the per-IP cooldown, even if a guess happens to be correct.
    expect((await login(app)).status).toBe(429);
    expect((await login(app, "wrong")).status).toBe(429);
    now += 14 * 60 * 1000;
    const stillBlocked = await login(app, "wrong");
    expect(stillBlocked.status).toBe(429);
    expect(Number(stillBlocked.headers["retry-after"])).toBe(60);
    now += 60 * 1000;
    expect((await login(app, "wrong")).status).toBe(401);
    expect((await login(app)).status).toBe(200);
    expect(
      (
        await request(app)
          .post("/api/teacher/login")
          .set("Content-Type", "application/json")
          .send("{")
      ).status,
    ).toBe(400);
    expect((await login(app, "x".repeat(3000))).status).toBe(400);
  });
  it("Không khóa chung sau hơn 30 lần sai; proxy phân biệt IP và bỏ qua IP giả phía trái", async () => {
    const app = createApp(
      readConfig({
        TEACHER_ACCESS_CODE: code,
        AI_PROVIDER: "mock",
        RENDER: "true",
      }),
    );
    const from = (ip, value = "wrong") =>
      login(app, value).set("X-Forwarded-For", ip);
    for (let i = 1; i <= 4; i++) {
      for (let n = 0; n < 10; n++)
        expect((await from(`203.0.113.${i}`)).status).toBe(401);
      expect((await from(`203.0.113.${i}`)).status).toBe(429);
    }
    expect((await from("198.51.100.10", code)).status).toBe(200);
    expect((await from("198.51.100.10")).status).toBe(401);
    // Render appends the source on the right. Changing a client-supplied prefix
    // cannot escape the counter of the same source.
    expect((await from("192.0.2.5, 203.0.113.1")).status).toBe(429);
    expect((await from("192.0.2.6, 203.0.113.1")).status).toBe(429);
    expect((await from("203.0.113.1", code)).status).toBe(429);
  });
  it("Chỉ tin proxy khi đã cấu hình; không bật trust proxy cho mọi nguồn", () => {
    expect(readConfig({}).trustProxyHops).toBe(0);
    expect(readConfig({ RENDER: "true" }).trustProxyHops).toBe(1);
    expect(
      readConfig({ RENDER: "true", TRUST_PROXY_HOPS: "0" }).trustProxyHops,
    ).toBe(0);
    for (const value of ["true", "-1", "6", "1.5"])
      expect(() => readConfig({ TRUST_PROXY_HOPS: value })).toThrow();
  });
  it("Phiên ngẫu nhiên hết hạn sau 24 giờ, logout thu hồi ở server, restart/đổi mã thu hồi phiên cũ", async () => {
    let now = Date.now();
    const app = createApp(config, { authNow: () => now });
    const first = await login(app);
    const second = await login(app);
    expect(first.body.expiresAt - now).toBe(24 * 60 * 60 * 1000);
    expect(first.body.token).toMatch(/^[a-f0-9]{64}$/);
    expect(first.body.token).not.toBe(second.body.token);
    expect(first.headers["cache-control"]).toBe("no-store");
    expect(first.text).not.toContain(code);
    const status = () =>
      request(app)
        .get("/api/teacher/session")
        .auth(first.body.token, { type: "bearer" });
    expect((await status()).status).toBe(200);
    expect(
      (
        await request(app)
          .post("/api/teacher/logout")
          .auth(first.body.token, { type: "bearer" })
      ).status,
    ).toBe(200);
    expect((await status()).status).toBe(401);
    now += 24 * 60 * 60 * 1000 - 1;
    expect(
      (
        await request(app)
          .get("/api/teacher/session")
          .auth(second.body.token, { type: "bearer" })
      ).status,
    ).toBe(200);
    now += 1;
    expect(
      (
        await request(app)
          .get("/api/teacher/session")
          .auth(second.body.token, { type: "bearer" })
      ).status,
    ).toBe(401);
    const restarted = createApp({
      ...config,
      teacherAccessCode: "another-teacher-secret",
    });
    expect(
      (
        await request(restarted)
          .get("/api/teacher/session")
          .auth(second.body.token, { type: "bearer" })
      ).status,
    ).toBe(401);
    expect((await login(restarted)).status).toBe(401);
  });
  it("Phiên hợp lệ tạo PNG; chỉ chủ phiên được polling và Authorization hoạt động qua CORS", async () => {
    const app = createApp({
      ...config,
      allowedOrigins: ["https://classroom.vercel.app"],
    });
    const a = (await login(app)).body.token;
    const b = (await login(app)).body.token;
    const token = randomUUID();
    const png = await sharp({
      create: { width: 100, height: 100, channels: 3, background: "#4262ce" },
    })
      .png()
      .toBuffer();
    const response = await request(app)
      .post("/api/generate-career-image")
      .auth(a, { type: "bearer" })
      .field("careerId", "doctor")
      .field("requestToken", token)
      .attach("image", png, {
        filename: "photo.png",
        contentType: "image/png",
      });
    expect(response.status).toBe(200);
    expect(
      (
        await request(app)
          .get("/api/generation-status/" + token)
          .auth(a, { type: "bearer" })
      ).body.phase,
    ).toBe("done");
    expect(
      (
        await request(app)
          .get("/api/generation-status/" + token)
          .auth(b, { type: "bearer" })
      ).status,
    ).toBe(404);
    const preflight = await request(app)
      .options("/api/teacher/login")
      .set("Origin", "https://classroom.vercel.app")
      .set("Access-Control-Request-Headers", "Authorization,Content-Type");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["access-control-allow-headers"]).toContain(
      "Authorization",
    );
  });
});
