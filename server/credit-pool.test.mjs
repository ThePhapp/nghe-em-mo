import { describe, expect, it, vi } from "vitest";
import { createCreditPool } from "./credit-pool.mjs";
import { readConfig } from "./config.mjs";
import { createApp } from "./app.mjs";
import request from "supertest";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
const config = readConfig({
  AI_PROVIDER: "wavespeed",
  WAVESPEED_API_KEY: "secret-1",
  WAVESPEED_API_KEY2: "secret-2",
  WAVESPEED_API_KEY3: "secret-3",
  TEACHER_ACCESS_CODE: "teacher-credit-test",
});
const offline = {
  fetcher: vi.fn(async () => {
    throw new Error("offline");
  }),
};
describe("Số dư và chuyển tài khoản — không gọi WaveSpeed thật", () => {
  it("Chọn thủ công, khóa dưới 0.1 và tự chuyển sau lượt dùng tài khoản đã chọn", async () => {
    const pool = createCreditPool(
      { ...config, initialBalances: [0.09, 0.1, 1] },
      offline,
    );
    expect(pool.snapshot().slots[0]).toMatchObject({ locked: true });
    expect(() => pool.select(1)).toThrow("Đã khóa");
    expect(() => pool.select("2")).toThrow("không hợp lệ");
    expect(() => pool.select(4)).toThrow("không hợp lệ");
    expect(pool.select(2).activeSlot).toBe(2);
    const lease = await pool.reserve(0.02);
    expect(lease.id).toBe(2);
    expect(() => pool.select(3)).toThrow("Đang xử lý");
    lease.settle(true);
    expect(pool.snapshot()).toMatchObject({ activeSlot: 3 });
    expect(pool.snapshot().slots[1]).toMatchObject({
      balance: 0.08,
      locked: true,
    });
    expect(() => pool.select(2)).toThrow("Đã khóa");
    expect(pool.select(3).activeSlot).toBe(3);
  });
  it("Không chọn key trống, trùng hoặc sai; nạp tiền rồi cập nhật sẽ mở khóa", async () => {
    let balance = 0.09;
    let time = 0;
    const pool = createCreditPool(
      { ...config, apiKeys: ["secret-1", "secret-1", ""] },
      {
        now: () => time,
        fetcher: async () => Response.json({ code: 200, data: { balance } }),
      },
    );
    expect(() => pool.select(2)).toThrow("Trùng key");
    expect(() => pool.select(3)).toThrow("Chưa cấu hình");
    const pending = pool.refresh();
    expect(() => pool.select(1)).toThrow("Đang xử lý");
    await pending;
    expect(() => pool.select(1)).toThrow("Đã khóa");
    time = 31000;
    balance = 1;
    await pool.refresh();
    expect(pool.select(1).slots[0].locked).toBe(false);
    const invalid = createCreditPool(config, {
      fetcher: async () => new Response("{}", { status: 401 }),
    });
    await invalid.refresh();
    expect(() => invalid.select(1)).toThrow("Key không hợp lệ");
  });
  it("Khởi tạo ba số dư, trừ đúng model và chuyển ngay khi còn dưới 0.1", async () => {
    const pool = createCreditPool(config, offline);
    expect(pool.snapshot().slots.map((s) => s.balance)).toEqual([0.577, 1, 1]);
    for (let i = 0; i < 8; i++) {
      const lease = await pool.reserve(0.06);
      expect(lease.id).toBe(1);
      lease.settle(true);
      lease.settle(true);
    }
    expect(pool.snapshot()).toMatchObject({ activeSlot: 2, busy: false });
    expect(pool.snapshot().slots[0].balance).toBe(0.097);
    const fast = await pool.reserve(0.02);
    expect(fast.id).toBe(2);
    fast.settle(true);
    expect(pool.snapshot().slots[1].balance).toBe(0.98);
    for (let i = 0; i < 45; i++) {
      const lease = await pool.reserve(0.02);
      expect(lease.id).toBe(2);
      lease.settle(true);
    }
    expect(pool.snapshot().slots[1].balance).toBe(0.08);
    expect(pool.snapshot().activeSlot).toBe(3);
    const third = await pool.reserve(0.06);
    expect(third.key).toBe("secret-3");
    third.settle(true);
    expect(pool.snapshot().slots[2].balance).toBe(0.94);
    expect(JSON.stringify(pool.snapshot())).not.toContain("secret");
  });
  it("Không đổi khi còn đúng 0.1; không trừ khi lỗi; không có giao dịch trùng", async () => {
    const pool = createCreditPool(
      { ...config, initialBalances: [0.16, 1, 1] },
      offline,
    );
    const lease = await pool.reserve(0.06);
    await expect(pool.reserve(0.06)).rejects.toMatchObject({ status: 429 });
    expect((await pool.refresh()).busy).toBe(true);
    lease.settle(true);
    expect(pool.snapshot().slots[0].balance).toBe(0.1);
    expect(pool.snapshot().activeSlot).toBe(1);
    const failure = await pool.reserve(0.02);
    failure.settle(false);
    expect(pool.snapshot().slots[0].balance).toBe(0.1);
    const next = await pool.reserve(0.02);
    next.settle(true);
    expect(pool.snapshot().slots[0].balance).toBe(0.08);
    expect(pool.snapshot().activeSlot).toBe(2);
  });
  it("Đối chiếu API balance, bỏ key sai hoặc hết tiền, không dùng key chưa cấu hình", async () => {
    const fetcher = vi.fn(async (url, options) => {
      expect(url).toBe("https://api.wavespeed.ai/api/v3/balance");
      if (options.headers.Authorization === "Bearer secret-1")
        return new Response("{}", { status: 401 });
      return Response.json({ code: 200, data: { balance: 0.3 } });
    });
    const pool = createCreditPool(
      { ...config, apiKeys: ["secret-1", "secret-2", ""] },
      { fetcher },
    );
    const lease = await pool.reserve(0.06);
    expect(lease.id).toBe(2);
    expect(fetcher).toHaveBeenCalledTimes(2);
    lease.settle(true);
    expect(pool.snapshot().slots[1]).toMatchObject({
      balance: 0.24,
      source: "estimate",
    });
    const empty = createCreditPool(
      { ...config, initialBalances: [0.09, 0.09, 0.09] },
      offline,
    );
    await expect(empty.reserve(0.02)).rejects.toMatchObject({ status: 402 });
    expect(empty.snapshot().busy).toBe(false);
  });
  it("Mock không gọi balance, key trùng không tạo ví mới, hết credit không tự retry", async () => {
    const fetcher = vi.fn();
    const mock = createCreditPool({ ...config, provider: "mock" }, { fetcher });
    await mock.refresh();
    expect(fetcher).not.toHaveBeenCalled();
    const pool = createCreditPool(
      { ...config, apiKeys: ["secret-1", "secret-1", "secret-3"] },
      offline,
    );
    expect(pool.snapshot().slots[1].configured).toBe(false);
    const lease = await pool.reserve(0.06);
    lease.settle(false, { status: 402 });
    expect(pool.snapshot().slots[0].balance).toBe(0);
    expect((await pool.reserve(0.06)).id).toBe(3);
  });
  it("Endpoint cần đăng nhập; controller giữ đúng key và trừ sau PNG hợp lệ", async () => {
    const credits = createCreditPool(
      { ...config, initialBalances: [0.12, 1, 1] },
      offline,
    );
    const png = await sharp({
      create: { width: 20, height: 20, channels: 3, background: "#5277f4" },
    })
      .png()
      .toBuffer();
    const generate = vi.fn(async () => png);
    const app = createApp(config, { generate, credits });
    expect((await request(app).get("/api/credits")).status).toBe(401);
    expect((await request(app).post("/api/credits/refresh")).status).toBe(401);
    expect(
      (await request(app).post("/api/credits/select").send({ id: 2 })).status,
    ).toBe(401);
    const login = await request(app)
      .post("/api/teacher/login")
      .send({ code: config.teacherAccessCode });
    const token = login.body.token;
    const choose = (id) =>
      request(app)
        .post("/api/credits/select")
        .auth(token, { type: "bearer" })
        .send({ id });
    expect((await choose(3)).body.activeSlot).toBe(3);
    expect((await choose("1")).status).toBe(400);
    expect((await choose(1)).body.activeSlot).toBe(1);
    const result = await request(app)
      .post("/api/generate-career-image")
      .auth(token, { type: "bearer" })
      .field("careerId", "doctor")
      .field("requestToken", randomUUID())
      .field("mode", "standard")
      .attach("image", png, "photo.png");
    expect(result.status).toBe(200);
    expect(generate.mock.calls[0][0].apiKey).toBe("secret-1");
    const balance = await request(app)
      .get("/api/credits")
      .auth(token, { type: "bearer" });
    expect(balance.body.activeSlot).toBe(2);
    expect(balance.body.slots[0].balance).toBe(0.06);
    const blocked = await choose(1);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe("API_SLOT_LOCKED");
    expect((await choose(3)).body.activeSlot).toBe(3);
    expect(balance.text).not.toContain("secret");
    expect(generate).toHaveBeenCalledTimes(1);
  });
});
