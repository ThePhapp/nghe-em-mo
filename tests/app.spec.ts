import { chooseCareer } from "./helpers/careers";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";

async function photo(page: Page) {
  const data = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480;
    c.height = 640;
    const x = c.getContext("2d")!;
    x.fillStyle = "#9bd3e8";
    x.fillRect(0, 0, 480, 640);
    x.fillStyle = "#efc19a";
    x.beginPath();
    x.arc(240, 200, 90, 0, Math.PI * 2);
    x.fill();
    x.fillStyle = "#3159d9";
    x.fillRect(110, 320, 260, 320);
    return c.toDataURL().split(",")[1];
  });
  return {
    name: "hoc-sinh.png",
    mimeType: "image/png",
    buffer: Buffer.from(data, "base64"),
  };
}
async function ready(page: Page) {
  await page.locator("input[type=file]").setInputFiles(await photo(page));
  await chooseCareer(page, "Bác sĩ");
}

test("Số dư ở góc màn hình cập nhật tài khoản ngay sau khi tạo ảnh", async ({
  page,
}) => {
  let switched = false;
  await page.route("**/api/credits{,/refresh}", (route) =>
    route.fulfill({
      json: {
        isMock: false,
        busy: false,
        activeSlot: switched ? 2 : 1,
        threshold: 0.1,
        slots: [switched ? 0.097 : 0.577, 1, 1].map((balance, i) => ({
          id: i + 1,
          configured: true,
          duplicate: false,
          balance,
          source: "estimate",
          invalid: false,
          error: "",
        })),
      },
    }),
  );
  const badge = page.getByRole("button", { name: "Xem số dư tạo ảnh" });
  await badge.click();
  await expect(page.getByRole("dialog")).toContainText("API 1 · Đang dùng");
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  await ready(page);
  switched = true;
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  await expect(badge).toContainText("1.000");
  await badge.click();
  await expect(page.getByRole("dialog")).toContainText("API 2 · Đang dùng");
  await expect(page.getByRole("dialog")).toContainText("$0.097");
});
test("Chọn API thủ công, khóa dưới ngưỡng và mở lại sau cập nhật số dư", async ({
  page,
}) => {
  let activeSlot = 3;
  let toppedUp = false;
  const choices: number[] = [];
  const snapshot = () => ({
    isMock: false,
    busy: false,
    activeSlot,
    threshold: 0.1,
    slots: [toppedUp ? 0.2 : 0.09, 0.1, 1].map((balance, i) => ({
      id: i + 1,
      balance,
      configured: true,
      invalid: false,
      duplicate: false,
      source: "estimate",
      error: "",
      locked: balance < 0.1,
      lockedReason: balance < 0.1 ? "Đã khóa: số dư dưới ngưỡng" : "",
    })),
  });
  await page.route("**/api/credits{,/refresh}", (route) =>
    route.fulfill({ json: snapshot() }),
  );
  await page.route("**/api/credits/select", async (route) => {
    const { id } = route.request().postDataJSON();
    choices.push(id);
    activeSlot = id;
    await route.fulfill({ json: snapshot() });
  });
  let generations = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/api/generate-career-image")) generations++;
  });
  await page.getByRole("button", { name: "Xem số dư tạo ảnh" }).click();
  const select = (id: number) =>
    page.getByRole("button", { name: `Chọn API ${id}`, exact: true });
  await expect(select(1)).toBeDisabled();
  await expect(
    page.getByText("Đã khóa: số dư dưới ngưỡng", { exact: true }),
  ).toBeVisible();
  await expect(select(2)).toBeEnabled();
  await select(2).click();
  await expect(page.getByRole("dialog")).toContainText("API 2 · Đang dùng");
  await expect(select(2)).toBeDisabled();
  await select(3).click();
  await expect(page.getByRole("dialog")).toContainText("API 3 · Đang dùng");
  toppedUp = true;
  await page.getByRole("button", { name: "Cập nhật số dư thực" }).click();
  await expect(select(1)).toBeEnabled();
  await select(1).click();
  await expect(page.getByRole("dialog")).toContainText("API 1 · Đang dùng");
  expect(choices).toEqual([2, 3, 1]);
  expect(generations).toBe(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Backend từ chối đổi khi đang tạo: giữ tài khoản, hiện lỗi, không tự gửi lại", async ({
  page,
}) => {
  let busy = false;
  let calls = 0;
  const snapshot = () => ({
    isMock: false,
    busy,
    activeSlot: 1,
    threshold: 0.1,
    slots: [0.577, 1, 1].map((balance, i) => ({
      id: i + 1,
      balance,
      configured: true,
      invalid: false,
      source: "estimate",
      error: "",
    })),
  });
  await page.route("**/api/credits{,/refresh}", (route) =>
    route.fulfill({ json: snapshot() }),
  );
  await page.route("**/api/credits/select", (route) => {
    calls++;
    busy = true;
    return route.fulfill({
      status: 409,
      json: {
        error: {
          code: "CREDIT_POOL_BUSY",
          message: "Đang xử lý. Vui lòng chờ trước khi đổi API.",
        },
      },
    });
  });
  await page.getByRole("button", { name: "Xem số dư tạo ảnh" }).click();
  await page.getByRole("button", { name: "Chọn API 2", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Vui lòng chờ trước khi đổi API",
  );
  await expect(page.getByRole("dialog")).toContainText("API 1 · Đang dùng");
  await expect(
    page.getByRole("button", { name: "Chọn API 3", exact: true }),
  ).toBeDisabled();
  expect(calls).toBe(1);
});

async function fakeCamera(page: Page, error?: string, delayed = false) {
  await page.addInitScript(
    ({ error, delayed }) => {
      const state = {
        calls: 0,
        streams: [] as MediaStream[],
        constraints: [] as MediaStreamConstraints[],
      };
      Object.assign(window, { cameraTest: state });
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", {
        configurable: true,
        value: async (constraints: MediaStreamConstraints) => {
          state.calls++;
          state.constraints.push(constraints);
          if (error) throw new DOMException("test", error);
          const c = document.createElement("canvas");
          c.width = 640;
          c.height = 480;
          const ctx = c.getContext("2d")!;
          ctx.fillStyle = "#a0cfff";
          ctx.fillRect(0, 0, 640, 480);
          const stream = c.captureStream(10);
          state.streams.push(stream);
          if (delayed) await new Promise((r) => setTimeout(r, 600));
          return stream;
        },
      });
      Object.defineProperty(navigator.mediaDevices, "enumerateDevices", {
        configurable: true,
        value: async () => [
          { kind: "videoinput", deviceId: "front", label: "Camera trước" },
          { kind: "videoinput", deviceId: "back", label: "Camera sau" },
        ],
      });
    },
    { error, delayed },
  );
}
const streamsStopped = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { cameraTest: { streams: MediaStream[] } }
    ).cameraTest.streams.every((s) =>
      s.getTracks().every((t) => t.readyState === "ended"),
    ),
  );

test.beforeEach(async ({ page }) => {
  await page.route("**/api/credits{,/refresh}", (route) =>
    route.fulfill({
      json: {
        isMock: false,
        busy: false,
        activeSlot: 1,
        threshold: 0.1,
        slots: [0.577, 1, 1].map((balance, i) => ({
          id: i + 1,
          configured: true,
          duplicate: false,
          balance,
          source: "estimate",
          invalid: false,
          error: "",
        })),
      },
    }),
  );
  await page.route("**/api/teacher/login", (route) =>
    route.fulfill({
      json: {
        token: "a".repeat(64),
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      },
    }),
  );
  await page.route("**/api/teacher/logout", (route) =>
    route.fulfill({ json: { ok: true } }),
  );
  await page.route("**/api/teacher/session", (route) =>
    route.fulfill({ json: { expiresAt: Date.now() + 24 * 60 * 60 * 1000 } }),
  );
  // API giả lập hoàn toàn; không phát sinh phí WaveSpeed.
  await page.route("**/api/ping", (route) =>
    route.fulfill({ json: { ok: true, status: "ok" } }),
  );
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        ready: true,
        isMock: false,
        provider: "wavespeed",
        model: "wavespeed-ai/qwen-image/edit-2511",
      },
    }),
  );
  await page.route("**/api/generation-status/*", (route) =>
    route.fulfill({ json: { phase: "generating" } }),
  );
  await page.route("**/api/generate-career-image", async (route) => {
    const image = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#a6c4ee";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    });
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      headers: {
        "X-Generation-Metadata": encodeURIComponent(
          JSON.stringify({
            provider: "wavespeed",
            model: "wavespeed-ai/qwen-image/edit-2511",
            isMock: false,
            elapsedMs: 2500,
            estimatedCostUsd: 0.02,
          }),
        ),
      },
      body: Buffer.from(image, "base64"),
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Nhập mã giáo viên", exact: true })
    .click();
  await page
    .getByLabel("Mã giáo viên", { exact: true })
    .fill("test-teacher-code-only");
  await page
    .getByRole("button", { name: "Mở quyền tạo ảnh", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("Tạo, tùy chỉnh, cắt ảnh, PNG, tạo lại và xóa kết quả khi đổi đầu vào", async ({
  page,
}) => {
  await ready(page);
  await page.getByRole("button", { name: "Cắt / chỉnh ảnh" }).click();
  await page.getByRole("slider", { name: "Phóng to" }).fill("1.5");
  await page.getByRole("button", { name: "Xoay 90°" }).click();
  await page.getByRole("button", { name: "Ảnh gốc", exact: true }).click();
  await page.getByRole("button", { name: "Dùng vùng cắt" }).click();
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "Thẻ minh họa nghề Bác sĩ" }),
  ).toBeVisible();
  await expect(page.locator(".preview-panel")).toHaveText("");
  await expect(page.locator(".preview-panel > *")).toHaveCount(1);
  await expect(page.locator(".preview-panel button")).toHaveCount(0);
  const coverage = await page.locator(".preview-panel").evaluate((panel) => {
    const frame = panel.getBoundingClientRect();
    const image = panel.querySelector("img")!.getBoundingClientRect();
    return {
      width: Math.abs(frame.width - image.width),
      height: Math.abs(frame.height - image.height),
    };
  });
  expect(coverage.width).toBeLessThan(1);
  expect(coverage.height).toBeLessThan(1);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải ảnh PNG", exact: true }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("hoc-sinh-1-bac-si.png");
  const bytes = await readFile((await file.path())!);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(bytes.readUInt32BE(16)).toBe(1080);
  expect(bytes.readUInt32BE(20)).toBe(1350);
  await page.getByRole("button", { name: "Tạo lại ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  await page.locator("input[type=file]").setInputFiles(await photo(page));
  await expect(page.locator(".preview-panel > img")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Tải tất cả dạng ZIP" }),
  ).toBeDisabled();
});
test("Thêm nhiều ảnh, nghề riêng, hàng đợi và ZIP thật", async ({ page }) => {
  const image = await photo(page);
  await page
    .locator("input[type=file]")
    .setInputFiles([image, { ...image, name: "ban-thu-hai.png" }]);
  await chooseCareer(page, "Bác sĩ");
  await page.locator(".student-tab").nth(1).locator("button").first().click();
  await chooseCareer(page, "Phi công");
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Phi công",
  );
  await chooseCareer(page, "other");
  await page.getByLabel("Hoặc nhập nghề").fill("Nhà bảo tồn");
  await page.getByRole("button", { name: "Tạo tất cả" }).click();
  await expect(page.getByText("2/2 thẻ ảnh đã hoàn thành")).toBeVisible();
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Tải tất cả dạng ZIP" }).click();
  const file = await pending;
  const zip = await JSZip.loadAsync(await readFile((await file.path())!));
  const names = Object.keys(zip.files);
  expect(names).toHaveLength(2);
  expect(names.some((n) => n.includes("nha-bao-ton"))).toBeTruthy();
  for (const name of names)
    expect((await zip.files[name].async("uint8array"))[0]).toBe(137);
  await expect(page.locator(".student-dot.done")).toHaveCount(2);
  await page.reload();
  await expect(page.getByText("0/1 thẻ ảnh đã hoàn thành")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});
test("Kiểm tra dữ liệu, định dạng, dung lượng và thêm/xóa học sinh", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Vui lòng thêm ảnh");
  await page.locator("input[type=file]").setInputFiles({
    name: "sai.gif",
    mimeType: "image/gif",
    buffer: Buffer.from("invalid"),
  });
  await expect(page.getByRole("alert")).toContainText("Chỉ nhận ảnh JPG");
  await page.locator("input[type=file]").setInputFiles({
    name: "qua-lon.png",
    mimeType: "image/png",
    buffer: Buffer.alloc(10 * 1024 * 1024 + 1),
  });
  await expect(page.getByRole("alert")).toContainText("vượt quá 10 MB");
  await page.locator("input[type=file]").setInputFiles(await photo(page));
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Vui lòng chọn hoặc nhập nghề",
  );
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .first()
    .click();
  await expect(page.locator(".student-tab")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Xóa học sinh 2", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Xóa học sinh 1", exact: true })
    .click();
  await expect(page.getByText("Bắt đầu với một học sinh")).toBeVisible();
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .last()
    .click();
  await expect(page.locator(".student-tab")).toHaveCount(1);
});
test("Camera chỉ xin quyền khi bấm, chụp lại, đổi camera, dùng ảnh và dừng luồng", async ({
  page,
}) => {
  await fakeCamera(page);
  await page.reload();
  expect(await page.evaluate(() => (window as any).cameraTest.calls)).toBe(0);
  await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Trước / sau" }).click();
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.getByLabel("Chọn camera").selectOption("back");
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Chụp", exact: true }).click();
  await expect(page.getByAltText("Ảnh vừa chụp")).toBeVisible();
  await page.getByRole("button", { name: "Chụp lại" }).click();
  await page.getByRole("button", { name: "Chụp", exact: true }).click();
  await page.getByRole("button", { name: "Dùng ảnh này" }).click();
  await expect(page.getByText("Ảnh của em đã sẵn sàng")).toBeVisible();
  expect(await streamsStopped(page)).toBe(true);
  await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Đóng camera", exact: true }).click();
  expect(await streamsStopped(page)).toBe(true);
  const state = await page.evaluate(() => (window as any).cameraTest);
  expect(state.constraints.every((c: any) => c.audio === false)).toBe(true);
});
for (const [error, message] of [
  ["NotAllowedError", "chưa cho phép"],
  ["NotFoundError", "Không tìm thấy"],
  ["NotReadableError", "đang bận"],
])
  test(`Camera: ${error} có hướng dẫn và vẫn tải ảnh được`, async ({
    page,
  }) => {
    await fakeCamera(page, error);
    await page.reload();
    await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
    await expect(page.getByRole("alert")).toContainText(message);
    await page
      .getByRole("button", { name: "Đóng camera", exact: true })
      .click();
    await page.locator("input[type=file]").setInputFiles(await photo(page));
    await expect(page.getByText("Ảnh của em đã sẵn sàng")).toBeVisible();
  });
test("Đóng trong khi đang xin quyền không để camera chạy ngầm", async ({
  page,
}) => {
  await fakeCamera(page, undefined, true);
  await page.reload();
  await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
  await page.getByRole("button", { name: "Đóng camera", exact: true }).click();
  await expect.poll(() => streamsStopped(page)).toBe(true);
});
test("Không tràn ngang, frontend chỉ gửi ảnh qua máy chủ cùng nguồn", async ({
  page,
}) => {
  const external: string[] = [];
  page.on("request", (req) => {
    if (
      /^https?:/.test(req.url()) &&
      !req.url().startsWith("http://localhost:5173")
    )
      external.push(req.url());
  });
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(external).toEqual([]);
});

test("Kéo thả WebP, chấp nhận JPG và báo lỗi ảnh hỏng", async ({ page }) => {
  await page.locator("input[type=file]").setInputFiles({
    name: "hong.png",
    mimeType: "image/png",
    buffer: Buffer.from("khong-phai-anh"),
  });
  await expect(page.getByRole("alert")).toContainText("Không đọc được ảnh");
  await page.locator(".dropzone").evaluate((element) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 100;
    canvas.getContext("2d")!.fillRect(0, 0, 100, 100);
    const encoded = canvas.toDataURL("image/webp").split(",")[1];
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], "anh.webp", { type: "image/webp" }));
    element.dispatchEvent(
      new DragEvent("drop", { bubbles: true, dataTransfer: transfer }),
    );
  });
  await expect(page.getByText("Ảnh của em đã sẵn sàng")).toBeVisible();
  const jpg = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 50;
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  await page.locator("input[type=file]").setInputFiles({
    name: "anh.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from(jpg, "base64"),
  });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.getByRole("button", { name: "Xóa ảnh", exact: true }).click();
  await expect(page.locator(".dropzone")).toBeVisible();
});

test("Hàng đợi tiếp tục sau học sinh thiếu ảnh, cấu hình riêng không đổi", async ({
  page,
}) => {
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .first()
    .click();
  await ready(page);
  await page.getByRole("button", { name: "Tạo tất cả" }).click();
  await expect(page.getByText("1/2 thẻ ảnh đã hoàn thành")).toBeVisible();
  await page.locator(".student-tab").first().locator("button").first().click();
  await expect(page.getByRole("alert")).toContainText("Vui lòng thêm ảnh");
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "",
  );
  await page.locator(".student-tab").nth(1).locator("button").first().click();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Bác sĩ",
  );
  await expect(page.locator(".preview-panel > img")).toBeVisible();
});

test("Camera ghi vào đúng học sinh và dừng khi rời màn hình", async ({
  page,
}) => {
  await fakeCamera(page);
  await page.reload();
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .first()
    .click();
  await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Chụp", exact: true }).click();
  await page.getByRole("button", { name: "Dùng ảnh này" }).click();
  await expect(page.getByText("Ảnh của em đã sẵn sàng")).toBeVisible();
  await page.locator(".student-tab").first().locator("button").first().click();
  await expect(page.locator(".dropzone")).toBeVisible();
  await page.getByRole("button", { name: "Chụp ảnh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Chụp", exact: true }),
  ).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await streamsStopped(page)).toBe(true);
});

test("Chỉ còn ảnh và nghề nghiệp, không hiển thị tên, độ tuổi hay nhãn cũ", async ({
  page,
}) => {
  await expect(page.getByLabel("Tên học sinh")).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  await expect(page.getByLabel("Bối cảnh")).toHaveCount(0);
  await expect(page.getByText(/demo/i)).toHaveCount(0);
  await expect(page.getByText("Phong cách", { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const labels: string[] = [];
    Object.assign(window, { cardLabels: labels });
    const draw = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (
      text,
      x,
      y,
      maxWidth,
    ) {
      labels.push(text);
      if (maxWidth === undefined) draw.call(this, text, x, y);
      else draw.call(this, text, x, y, maxWidth);
    };
  });
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  const labels = await page.evaluate(
    () => (window as any).cardLabels as string[],
  );
  expect(labels).toEqual([]);
  expect(labels.join(" ")).not.toMatch(
    /demo|Tự động phù hợp|Ảnh chân thực|Nhà khám phá nhỏ/i,
  );
  await chooseCareer(page, "Giáo viên");
  await expect(page.locator(".preview-panel > img")).toHaveCount(0);
});

test("Thiếu API key báo cách điền .env, không tạo kết quả giả hoặc tự thử lại", async ({
  page,
}) => {
  let requests = 0;
  await page.route("**/api/generate-career-image", async (route) => {
    requests++;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        ok: false,
        error: {
          code: "MISSING_API_KEY",
          message:
            "Chưa có API key. Điền WAVESPEED_API_KEY trong file .env rồi khởi động lại ứng dụng.",
        },
      }),
    });
  });
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("WAVESPEED_API_KEY");
  await expect(page.locator(".preview-panel > img")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Tải tất cả dạng ZIP" }),
  ).toBeDisabled();
  expect(requests).toBe(1);
});

test("Gửi đúng ảnh và nghề tới máy chủ, hiện lỗi quota không rò key ở frontend", async ({
  page,
}) => {
  let body = "";
  await page.route("**/api/generate-career-image", async (route) => {
    body = route.request().postDataBuffer()!.toString();
    expect(route.request().headers()["x-goog-api-key"]).toBeUndefined();
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      body: JSON.stringify({
        ok: false,
        error: {
          code: "AI_QUOTA_EXCEEDED",
          message:
            "WaveSpeed đã giới hạn lượt tạo hoặc hết hạn mức thanh toán.",
        },
      }),
    });
  });
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("hạn mức thanh toán");
  expect(body).toContain('name="image"');
  expect(body).toContain("doctor");
  expect(body).not.toContain('name="consent"');
  expect(body).not.toContain("4:5");
  expect(body).not.toContain("studentName");
  expect(body).not.toContain("WAVESPEED_API_KEY");
});

test("Chỉ tạo khi bấm nút, đổi nghề không gọi API và bấm lặp không tạo trùng", async ({
  page,
}) => {
  let calls = 0;
  await page.route("**/api/generate-career-image", async (route) => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.fulfill({
      status: 402,
      json: {
        error: {
          code: "AI_CREDIT_EXHAUSTED",
          message: "Tài khoản API đã hết credit.",
        },
      },
    });
  });
  await ready(page);
  expect(calls).toBe(0);
  await chooseCareer(page, "Phi công");
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Tạo ảnh", exact: true }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Tạo ảnh", exact: true })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });
  await expect(page.getByRole("alert")).toContainText("hết credit");
  expect(calls).toBe(1);
  await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Phi công",
  );
});

test("Metadata Mock phân biệt kết quả và thời gian thực bên ngoài khung ảnh", async ({
  page,
}) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ready: true, isMock: true, provider: "mock" } }),
  );
  await page.reload();
  await expect(page.locator(".mode-note")).toContainText("MOCK");
  await page.route("**/api/generate-career-image", async (route) => {
    const image = await photo(page);
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: image.buffer,
      headers: {
        "X-Generation-Metadata": encodeURIComponent(
          JSON.stringify({
            provider: "mock",
            model: "wavespeed-ai/qwen-image/edit-2511",
            isMock: true,
            elapsedMs: 1234,
            estimatedCostUsd: 0,
          }),
        ),
      },
    });
  });
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".generation-info")).toContainText(
    "Ảnh mô phỏng (MOCK)",
  );
  await expect(page.locator(".generation-info")).toContainText("1,234 giây");
  await expect(page.locator(".preview-panel")).toHaveText("");
});

test("Biểu tượng máy chủ báo kết nối, mất kết nối và phục hồi mà không mất ảnh", async ({
  page,
}) => {
  await ready(page);
  await expect(page.locator(".backend-status")).toHaveClass(/\bconnected\b/);
  let connected = false;
  await page.route("**/api/ping", (route) =>
    connected
      ? route.fulfill({ json: { ok: true, status: "ok" } })
      : route.abort(),
  );
  await page.getByRole("button", { name: /Máy chủ: đã kết nối/ }).click();
  await expect(page.locator(".backend-status")).toHaveClass(/\bdisconnected\b/);
  await expect(
    page.getByRole("button", { name: /Máy chủ: mất kết nối/ }),
  ).toBeEnabled();
  await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Bác sĩ",
  );
  connected = true;
  await page.getByRole("button", { name: /Máy chủ: mất kết nối/ }).click();
  await expect(
    page.getByRole("button", { name: /Máy chủ: đã kết nối/ }),
  ).toBeEnabled();
});

test("Tự kiểm tra máy chủ định kỳ, tạm dừng khi ẩn và kiểm tra khi quay lại", async ({
  page,
}) => {
  await page.clock.install();
  let pings = 0;
  await page.route("**/api/ping", async (route) => {
    pings++;
    await route.fulfill({ json: { ok: true, status: "ok" } });
  });
  await page.reload();
  await expect(page.locator(".backend-status")).toHaveClass(/\bconnected\b/);
  const initial = pings;
  await page.clock.fastForward(30000);
  await expect.poll(() => pings).toBeGreaterThan(initial);
  await expect(page.locator(".backend-status")).toHaveClass(/\bconnected\b/);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const hiddenCount = pings;
  await page.clock.fastForward(60000);
  expect(pings).toBe(hiddenCount);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      configurable: true,
      value: false,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect.poll(() => pings).toBeGreaterThan(hiddenCount);
});

test("Mã giáo viên: hủy, nhập sai, mở quyền, gửi Bearer và khóa lại không mất ảnh", async ({
  page,
}) => {
  await ready(page);
  await page.getByRole("button", { name: "Khóa phiên giáo viên" }).click();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  let generations = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/api/generate-career-image")) {
      generations++;
      expect(req.headers().authorization).toBe("Bearer " + "b".repeat(64));
    }
  });
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Đóng", exact: true }).click();
  expect(generations).toBe(0);
  await page.route("**/api/teacher/login", (route) => {
    const valid = route.request().postDataJSON().code === "valid-teacher-code";
    return route.fulfill({
      status: valid ? 200 : 401,
      json: valid
        ? { token: "b".repeat(64), expiresAt: Date.now() + 3600000 }
        : {
            error: {
              code: "INVALID_TEACHER_CODE",
              message: "Mã giáo viên chưa đúng.",
            },
          },
    });
  });
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await page.getByLabel("Mã giáo viên", { exact: true }).fill("wrong");
  await page
    .getByRole("button", { name: "Mở quyền tạo ảnh", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("chưa đúng");
  expect(generations).toBe(0);
  await page
    .getByLabel("Mã giáo viên", { exact: true })
    .fill("valid-teacher-code");
  await page
    .getByRole("button", { name: "Mở quyền tạo ảnh", exact: true })
    .click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  expect(generations).toBe(1);
  await page.getByRole("button", { name: "Khóa phiên giáo viên" }).click();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Bác sĩ",
  );
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  const storage = await page.evaluate(() => ({
    local: localStorage.length,
    session: sessionStorage.length,
  }));
  expect(storage).toEqual({ local: 0, session: 0 });
});

test("Phiên bị thu hồi: dừng hàng đợi, không tự gửi lại, giữ đầu vào để đăng nhập lại", async ({
  page,
}) => {
  const file = await photo(page);
  await page
    .locator("input[type=file]")
    .setInputFiles([file, { ...file, name: "hoc-sinh-2.png" }]);
  for (const index of [1, 2]) {
    await page
      .getByRole("button", { name: `Học sinh ${index}`, exact: true })
      .click();
    await chooseCareer(page, "Bác sĩ");
  }
  let calls = 0;
  await page.route("**/api/generate-career-image", (route) => {
    calls++;
    return route.fulfill({
      status: 401,
      json: {
        error: {
          code: "TEACHER_AUTH_REQUIRED",
          message: "Vui lòng nhập mã giáo viên. Phiên đã hết hạn.",
        },
      },
    });
  });
  await page.getByRole("button", { name: "Tạo tất cả", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tạo tất cả", exact: true }),
  ).toBeEnabled();
  expect(calls).toBe(1);
  await page.getByRole("button", { name: "Học sinh 1", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("hết hạn");
  await expect(page.getByAltText("Ảnh gốc học sinh")).toBeVisible();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Bác sĩ",
  );
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(calls).toBe(1);
});

test("Tải lại giữ phiên giáo viên, xóa ảnh; khóa lại xóa phiên và hộp mã không tràn màn hình", async ({
  page,
}) => {
  await ready(page);
  const stored = await page.evaluate(() =>
    sessionStorage.getItem("career-teacher-session"),
  );
  expect(stored).not.toContain("test-teacher-code-only");
  expect(JSON.parse(stored!).token).toBe("a".repeat(64));
  let logins = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/api/teacher/login")) logins++;
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Khóa phiên giáo viên" }),
  ).toBeVisible();
  await expect(page.getByAltText("Ảnh gốc học sinh")).toHaveCount(0);
  await ready(page);
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  expect(logins).toBe(0);
  await page.getByRole("button", { name: "Khóa phiên giáo viên" }).click();
  expect(
    await page.evaluate(() => sessionStorage.getItem("career-teacher-session")),
  ).toBeNull();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nhập mã giáo viên" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const bounds = await page.getByRole("dialog").boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("Phiên được lưu hết hạn hoặc bị server thu hồi sẽ yêu cầu nhập lại", async ({
  page,
}) => {
  await page.evaluate(() => {
    const saved = JSON.parse(sessionStorage.getItem("career-teacher-session")!);
    saved.expiresAt = Date.now() - 1000;
    sessionStorage.setItem("career-teacher-session", JSON.stringify(saved));
  });
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("career-teacher-session")),
  ).toBeNull();
  await page.getByRole("button", { name: "Nhập mã giáo viên" }).click();
  await page
    .getByLabel("Mã giáo viên", { exact: true })
    .fill("test-teacher-code-only");
  await page
    .getByRole("button", { name: "Mở quyền tạo ảnh", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.route("**/api/teacher/session", (route) =>
    route.fulfill({
      status: 401,
      json: { error: { code: "TEACHER_AUTH_REQUIRED" } },
    }),
  );
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Nhập mã giáo viên" }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => sessionStorage.getItem("career-teacher-session")),
  ).toBeNull();
});

test("Thẻ nghề sinh động: chọn nhanh, tìm không dấu, lọc nhóm, nghề riêng và không có checkbox", async ({
  page,
}) => {
  await expect(page.getByRole("checkbox")).toHaveCount(0);
  await expect(page.locator(".career-quick-picks button")).toHaveCount(6);
  await page.getByRole("button", { name: "Bác sĩ", exact: true }).click();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Bác sĩ",
  );
  await expect(page.locator(".career-choice")).toContainText(
    "Chăm sóc sức khỏe",
  );
  await page.locator(".career-choice").click();
  await page.getByLabel("Tìm nghề nghiệp").fill("bac si");
  await expect(page.locator(".career-card")).toHaveCount(2);
  await page.getByLabel("Tìm nghề nghiệp").fill("");
  await page.getByRole("button", { name: "Khám phá", exact: true }).click();
  await expect(page.locator(".career-card")).toHaveCount(2);
  await page.getByRole("button", { name: "Phi công", exact: true }).click();
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Phi công",
  );
  await page.locator(".career-choice").click();
  await expect(
    page.getByRole("button", { name: "Phi công", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Tìm nghề nghiệp").fill("nghe chua co trong danh sach");
  await expect(
    page.getByText("Chưa tìm thấy nghề này.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Nghề khác của em/ }).click();
  await page
    .getByPlaceholder("Ví dụ: Nhà bảo tồn động vật")
    .fill("Nhà thám hiểm đại dương");
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Nhà thám hiểm đại dương",
  );
  await chooseCareer(page, "Họa sĩ");
  await expect(
    page.getByPlaceholder("Ví dụ: Nhà bảo tồn động vật"),
  ).toHaveCount(0);
  await expect(page.locator(".career-choice")).toHaveAttribute(
    "data-career",
    "Họa sĩ",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("Tệp nhạc chờ MP4 đọc được trên trình duyệt", async ({ page }) => {
  const duration = await page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const audio = new Audio("/media/loading-music.mp4");
        const timer = setTimeout(() => {
          audio.removeAttribute("src");
          audio.load();
          reject(new Error("Media timeout"));
        }, 10000);
        audio.onloadedmetadata = () => {
          clearTimeout(timer);
          const duration = audio.duration;
          audio.removeAttribute("src");
          audio.load();
          resolve(duration);
        };
        audio.onerror = () => {
          clearTimeout(timer);
          reject(new Error("Media cannot be decoded"));
        };
        audio.preload = "metadata";
        audio.load();
      }),
  );
  expect(Number.isFinite(duration)).toBe(true);
  expect(duration).toBeGreaterThan(0);
});

test("Đổi chế độ riêng từng học sinh, chỉ gửi model đã chọn khi bấm tạo", async ({
  page,
}) => {
  await ready(page);
  await expect(page.getByLabel("Chế độ tạo ảnh").locator("option")).toHaveCount(
    2,
  );
  await expect(
    page.getByText("FLUX.2 Pro Edit", { exact: true }),
  ).toBeVisible();
  let calls = 0;
  let body = "";
  page.on("request", (request) => {
    if (request.url().endsWith("/api/generate-career-image")) {
      calls++;
      body = request.postData() || "";
    }
  });
  await expect(page.getByLabel("Chế độ tạo ảnh")).toHaveValue("standard");
  await page.getByLabel("Chế độ tạo ảnh").selectOption("fast");
  await expect(
    page.getByText("Qwen Image Edit 2511", { exact: true }),
  ).toBeVisible();
  expect(calls).toBe(0);
  await page
    .getByRole("button", { name: "Thêm học sinh", exact: true })
    .click();
  await expect(page.getByLabel("Chế độ tạo ảnh")).toHaveValue("standard");
  await page.getByRole("button", { name: "Học sinh 1", exact: true }).click();
  await expect(page.getByLabel("Chế độ tạo ảnh")).toHaveValue("fast");
  await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  expect(body).toContain('name="mode"');
  expect(body).toContain("fast");
  expect(calls).toBe(1);
  await page.getByLabel("Chế độ tạo ảnh").selectOption("standard");
  await expect(page.locator(".preview-panel > img")).toBeVisible();
  expect(calls).toBe(1);
});

for (const outcome of ["success", "error"])
  test(`Nhạc chờ tự phát và dừng khi ${outcome}, có thể tắt/phát lại`, async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const events = { plays: [] as boolean[], pauses: 0 };
      Object.assign(window, { musicEvents: events });
      HTMLMediaElement.prototype.play = function () {
        events.plays.push(this.muted);
        return Promise.resolve();
      };
      HTMLMediaElement.prototype.pause = function () {
        events.pauses++;
      };
    });
    await page.reload();
    await ready(page);
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    await page.route("**/api/generate-career-image", async (route) => {
      await pending;
      if (outcome === "success") await route.fallback();
      else
        await route.fulfill({
          status: 502,
          json: { error: { code: "TEST", message: "Chưa tạo được ảnh." } },
        });
    });
    await page.getByRole("button", { name: "Tạo ảnh", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Tắt nhạc chờ", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() =>
        (
          window as unknown as { musicEvents: { plays: boolean[] } }
        ).musicEvents.plays.includes(false),
      ),
    ).toBe(true);
    await page
      .getByRole("button", { name: "Tắt nhạc chờ", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Phát nhạc chờ", exact: true })
      .click();
    await expect(
      page.getByRole("button", { name: "Tắt nhạc chờ", exact: true }),
    ).toBeVisible();
    const pauses = await page.evaluate(
      () =>
        (window as unknown as { musicEvents: { pauses: number } }).musicEvents
          .pauses,
    );
    finish();
    if (outcome === "success")
      await expect(page.locator(".preview-panel > img")).toBeVisible();
    else
      await expect(page.getByRole("alert")).toContainText("Chưa tạo được ảnh");
    await expect(page.getByRole("button", { name: /nhạc chờ/ })).toHaveCount(0);
    expect(
      await page.evaluate(
        () =>
          (window as unknown as { musicEvents: { pauses: number } }).musicEvents
            .pauses,
      ),
    ).toBeGreaterThan(pauses);
  });
