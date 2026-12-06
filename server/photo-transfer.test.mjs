import { beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { createApp } from "./app.mjs";
import { readConfig } from "./config.mjs";

const config = readConfig({
  TEACHER_ACCESS_CODE: "transfer-teacher-test",
  AI_PROVIDER: "mock",
});
let png;
beforeAll(async () => {
  png = await sharp({
    create: { width: 240, height: 320, channels: 3, background: "#4374d6" },
  })
    .jpeg()
    .withMetadata()
    .toBuffer();
});
async function teacher(app) {
  return (
    await request(app)
      .post("/api/teacher/login")
      .send({ code: config.teacherAccessCode })
  ).body.token;
}
const create = (app, token) =>
  request(app).post("/api/photo-transfers").auth(token, { type: "bearer" });
const send = (
  app,
  token,
  { image = png, consent = "true", mimeType = "image/jpeg" } = {},
) =>
  request(app)
    .post("/api/photo-transfer-upload")
    .set("X-Photo-Transfer", token)
    .field("consent", consent)
    .attach("image", image, { filename: "photo.jpg", contentType: mimeType });

describe("Chuyển ảnh điện thoại: một ảnh, hết hạn, chỉ bộ nhớ; không AI", () => {
  it("Tạo QR cần đăng nhập; điện thoại không được nhận ảnh, đọc phiên riêng hoặc tạo AI", async () => {
    const generate = vi.fn();
    const app = createApp(config, { generate });
    expect((await request(app).post("/api/photo-transfers")).status).toBe(401);
    const owner = await teacher(app);
    const other = await teacher(app);
    const res = await create(app, owner);
    expect(res.status).toBe(201);
    const { id, uploadToken, expiresAt } = res.body;
    expect(uploadToken).toMatch(/^[a-f0-9]{64}$/);
    expect(expiresAt - Date.now()).toBeGreaterThan(299000);
    expect(res.text).not.toContain(owner);
    expect(
      (
        await request(app)
          .get("/api/photo-transfers/" + id)
          .auth(other, { type: "bearer" })
      ).status,
    ).toBe(410);
    expect(
      (
        await request(app)
          .get(`/api/photo-transfers/${id}/image`)
          .set("X-Photo-Transfer", uploadToken)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/generate-career-image")
          .set("X-Photo-Transfer", uploadToken)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/photo-transfer-info")
          .set("X-Photo-Transfer", uploadToken)
      ).body.status,
    ).toBe("waiting");
    expect(generate).not.toHaveBeenCalled();
  });
  it("Gửi ảnh không cần mã giáo viên; chống gửi lặp; chuẩn hóa và xóa sau khi máy tính xác nhận", async () => {
    const generate = vi.fn();
    const app = createApp(config, { generate });
    const owner = await teacher(app);
    const { id, uploadToken } = (await create(app, owner)).body;
    expect((await send(app, uploadToken)).status).toBe(200);
    expect((await send(app, uploadToken)).status).toBe(409);
    expect(
      (
        await request(app)
          .get("/api/photo-transfers/" + id)
          .auth(owner, { type: "bearer" })
      ).body.status,
    ).toBe("ready");
    const photo = await request(app)
      .get(`/api/photo-transfers/${id}/image`)
      .auth(owner, { type: "bearer" });
    expect(photo.status).toBe(200);
    expect((await sharp(photo.body).metadata()).exif).toBeUndefined();
    expect(photo.headers["cache-control"]).toBe("no-store");
    expect(
      (
        await request(app)
          .post(`/api/photo-transfers/${id}/close`)
          .auth(owner, { type: "bearer" })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/photo-transfers/${id}/image`)
          .auth(owner, { type: "bearer" })
      ).status,
    ).toBe(410);
    expect((await send(app, uploadToken)).status).toBe(410);
    expect(generate).not.toHaveBeenCalled();
  });
  it("Từ chối ảnh hỏng/quá lớn/sai định dạng/thiếu đồng ý nhưng vẫn cho gửi lại ảnh hợp lệ", async () => {
    const app = createApp({ ...config, maxImageSize: 1024 });
    const { uploadToken } = (await create(app, await teacher(app))).body;
    expect(
      (await send(app, uploadToken, { image: Buffer.from("bad") })).body.error
        .code,
    ).toBe("INVALID_IMAGE");
    expect(
      (await send(app, uploadToken, { image: Buffer.alloc(1025) })).status,
    ).toBe(413);
    expect(
      (await send(app, uploadToken, { mimeType: "image/gif" })).status,
    ).toBe(400);
    expect(
      (
        await send(app, uploadToken, {
          consent: "false",
          image: Buffer.from("tiny"),
        })
      ).status,
    ).toBe(403);
    const tiny = await sharp(png).resize(10, 10).png().toBuffer();
    expect(
      (await send(app, uploadToken, { image: tiny, mimeType: "image/png" }))
        .status,
    ).toBe(200);
  });
  it("Hết hạn 5 phút, đóng phiên hoặc khóa giáo viên đều vô hiệu mã QR", async () => {
    let now = Date.now();
    const app = createApp(config, { transferNow: () => now });
    const owner = await teacher(app);
    const first = (await create(app, owner)).body;
    await send(app, first.uploadToken);
    now += 5 * 60 * 1000;
    expect((await send(app, first.uploadToken)).status).toBe(410);
    expect(
      (
        await request(app)
          .get(`/api/photo-transfers/${first.id}/image`)
          .auth(owner, { type: "bearer" })
      ).status,
    ).toBe(410);
    const second = (await create(app, owner)).body;
    await request(app)
      .post("/api/teacher/logout")
      .auth(owner, { type: "bearer" });
    expect((await send(app, second.uploadToken)).status).toBe(410);
    expect((await send(app, "fake")).status).toBe(410);
  });
  it("Giới hạn số QR và CORS cho header chuyển ảnh khi Vercel/Render khác origin", async () => {
    const app = createApp({
      ...config,
      allowedOrigins: ["https://classroom.vercel.app"],
    });
    const owner = await teacher(app);
    for (let i = 0; i < 3; i++)
      expect((await create(app, owner)).status).toBe(201);
    expect((await create(app, owner)).status).toBe(429);
    const res = await request(app)
      .options("/api/photo-transfer-upload")
      .set("Origin", "https://classroom.vercel.app")
      .set("Access-Control-Request-Headers", "X-Photo-Transfer");
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-headers"]).toContain(
      "X-Photo-Transfer",
    );
  });
});
