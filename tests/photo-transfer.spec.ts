import { test, expect, devices } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";
import type { Server } from "node:http";
import sharp from "sharp";
import { createApp } from "../server/app.mjs";
import { readConfig } from "../server/config.mjs";

let server: Server;
let backend: string;
let photo: Buffer;
test.beforeAll(async () => {
  // Every request reaches an actual isolated backend in Mock Mode, never the real AI key.
  const app = createApp(
    readConfig({
      AI_PROVIDER: "mock",
      TEACHER_ACCESS_CODE: "phone-transfer-test-code",
      ALLOWED_ORIGINS: "http://localhost:5173",
    }),
  );
  server = await new Promise<Server>((resolve) => {
    const running = app.listen(0, "127.0.0.1", () => resolve(running));
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing server port");
  backend = `http://127.0.0.1:${address.port}`;
  photo = await sharp({
    create: { width: 240, height: 320, channels: 3, background: "#73b5e6" },
  })
    .png()
    .toBuffer();
});
test.afterAll(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) =>
    server ? server.close(() => resolve()) : resolve(),
  );
});
async function connect(context: BrowserContext) {
  await context.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({
      url: backend + url.pathname + url.search,
    });
    await route.fulfill({ response });
  });
}
async function login(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Nhập mã giáo viên" }).click();
  await page
    .getByLabel("Mã giáo viên", { exact: true })
    .fill("phone-transfer-test-code");
  await page.getByRole("button", { name: "Mở quyền tạo ảnh" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
async function pairing(page: Page) {
  await page.getByRole("button", { name: "Tải ảnh lên", exact: true }).click();
  await page
    .getByRole("button", { name: "Tải lên từ điện thoại", exact: false })
    .click();
  await expect(page.getByAltText("Mã QR gửi ảnh từ điện thoại")).toBeVisible();
  const link = await page
    .getByRole("link", { name: "Mở trang gửi ảnh" })
    .getAttribute("href");
  expect(link).toMatch(/\?gui-anh=1#[a-f0-9]{64}$/);
  return link!;
}

test("Điện thoại riêng gửi ảnh vào đúng học sinh; không lộ phiên giáo viên, không tự gọi AI, xóa ảnh tạm", async ({
  browser,
  context,
  page,
}) => {
  await connect(context);
  await login(page);
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .click();
  await page.getByLabel("Chọn nghề nghiệp").selectOption("Phi công");
  const link = await pairing(page);
  const phoneContext = await browser.newContext({ ...devices["iPhone 13"] });
  await connect(phoneContext);
  const phone = await phoneContext.newPage();
  let aiCalls = 0;
  context.on("request", (req) => {
    if (req.url().endsWith("/api/generate-career-image")) aiCalls++;
  });
  phone.on("request", (req) => {
    if (req.url().includes("/api/photo-transfer-"))
      expect(req.headers().authorization).toBeUndefined();
  });
  try {
    await phone.goto(link);
    await expect(
      phone.getByRole("button", { name: "Gửi lên máy tính" }),
    ).toBeDisabled();
    await phone.getByLabel("Chọn ảnh gửi lên máy tính").setInputFiles({
      name: "phone.png",
      mimeType: "image/png",
      buffer: photo,
    });
    await expect(phone.getByAltText("Ảnh sẽ gửi lên máy tính")).toBeVisible();
    await phone.getByRole("checkbox").check();
    await phone.getByRole("button", { name: "Gửi lên máy tính" }).click();
    await expect(
      phone.getByRole("heading", { name: "Đã gửi ảnh!" }),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
    await expect(page.getByLabel("Chọn nghề nghiệp")).toHaveValue("Phi công");
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    expect(aiCalls).toBe(0);
    await page.getByRole("button", { name: "Học sinh 1", exact: true }).click();
    await expect(page.getByAltText("Ảnh gốc học sinh")).toHaveCount(0);
    await page.getByRole("button", { name: "Học sinh 2", exact: true }).click();
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
    await expect(page.locator(".preview-panel > img")).toBeVisible();
    expect(aiCalls).toBe(1); // Explicitly Mock: demonstrates that creation requires teacher action.
    await phone.reload();
    await expect(phone.getByRole("alert")).toContainText("đã đóng");
    expect(await phone.evaluate(() => sessionStorage.length)).toBe(0);
  } finally {
    await phoneContext.close();
  }
});

test("Chụp ảnh trên điện thoại, dừng camera và gửi về máy tính", async ({
  browser,
  context,
  page,
}) => {
  await connect(context);
  await login(page);
  const link = await pairing(page);
  const phoneContext = await browser.newContext({ ...devices["iPhone 13"] });
  await connect(phoneContext);
  await phoneContext.addInitScript(() => {
    Object.assign(window, { testStreams: [] as MediaStream[] });
    Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
      configurable: true,
      value: async () => {
        const canvas = document.createElement("canvas");
        canvas.width = 480;
        canvas.height = 640;
        canvas.getContext("2d")!.fillRect(0, 0, 480, 640);
        const stream = canvas.captureStream(10);
        (window as unknown as { testStreams: MediaStream[] }).testStreams.push(
          stream,
        );
        return stream;
      },
    });
    Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
      configurable: true,
      value: async () => [],
    });
  });
  const phone = await phoneContext.newPage();
  try {
    await phone.goto(link);
    await phone.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
    await expect(
      phone.getByRole("button", { name: "Chụp", exact: true }),
    ).toBeEnabled();
    await phone.getByRole("button", { name: "Chụp", exact: true }).click();
    await phone.getByRole("button", { name: "Dùng ảnh này" }).click();
    await expect(phone.getByAltText("Ảnh sẽ gửi lên máy tính")).toBeVisible();
    expect(
      await phone.evaluate(() =>
        (window as unknown as { testStreams: MediaStream[] }).testStreams.every(
          (stream) =>
            stream.getTracks().every((track) => track.readyState === "ended"),
        ),
      ),
    ).toBe(true);
    await phone.getByRole("checkbox").check();
    await phone.getByRole("button", { name: "Gửi lên máy tính" }).click();
    await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  } finally {
    await phoneContext.close();
  }
});

test("Hủy QR chặn gửi ảnh; menu tải lên từ máy tính vẫn mở chọn file", async ({
  browser,
  context,
  page,
}) => {
  await connect(context);
  await login(page);
  const link = await pairing(page);
  await page.getByRole("button", { name: "Đóng phiên nhận ảnh" }).click();
  const phoneContext = await browser.newContext();
  await connect(phoneContext);
  const phone = await phoneContext.newPage();
  try {
    await phone.goto(link);
    await expect(phone.getByRole("alert")).toContainText("đã đóng");
    await page
      .getByRole("button", { name: "Tải ảnh lên", exact: true })
      .click();
    const chooser = page.waitForEvent("filechooser");
    await page
      .getByRole("button", { name: "Tải lên từ máy tính", exact: false })
      .click();
    await (
      await chooser
    ).setFiles({ name: "computer.png", mimeType: "image/png", buffer: photo });
    await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  } finally {
    await phoneContext.close();
  }
});

test("Mất mạng khi gửi giữ ảnh để thử lại, không tự gửi trùng", async ({
  browser,
  context,
  page,
}) => {
  await connect(context);
  await login(page);
  const link = await pairing(page);
  const phoneContext = await browser.newContext({ ...devices["iPhone 13"] });
  await connect(phoneContext);
  let attempts = 0;
  await phoneContext.route("**/api/photo-transfer-upload", async (route) => {
    attempts++;
    if (attempts === 1) return route.abort();
    const response = await route.fetch({
      url: backend + "/api/photo-transfer-upload",
    });
    await route.fulfill({ response });
  });
  const phone = await phoneContext.newPage();
  try {
    await phone.goto(link);
    await phone
      .getByLabel("Chọn ảnh gửi lên máy tính")
      .setInputFiles({
        name: "photo.png",
        mimeType: "image/png",
        buffer: photo,
      });
    await phone.getByRole("checkbox").check();
    await phone.getByRole("button", { name: "Gửi lên máy tính" }).click();
    await expect(phone.getByRole("alert")).toContainText("Mất kết nối");
    await expect(phone.getByAltText("Ảnh sẽ gửi lên máy tính")).toBeVisible();
    expect(attempts).toBe(1);
    await phone.getByRole("button", { name: "Gửi lên máy tính" }).click();
    await expect(
      phone.getByRole("heading", { name: "Đã gửi ảnh!" }),
    ).toBeVisible();
    await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
    expect(attempts).toBe(2);
  } finally {
    await phoneContext.close();
  }
});
