import { describe, expect, it, vi, afterEach } from "vitest";
import { normalize, safeFilename } from "./careers";
import { ApiImageProvider } from "./providers/ApiImageProvider";
import { newStudent } from "./types";
import { apiUrl } from "./services/api";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Frontend: cấu hình và gửi ảnh riêng tư", () => {
  it("Gọi đúng backend Render mà không đổi URL ảnh blob", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://career-api.onrender.com/");
    expect(apiUrl("/api/health")).toBe(
      "https://career-api.onrender.com/api/health",
    );
    const fetcher = vi.fn(async (url: string) => {
      if (url === "blob:photo")
        return new Response(new Blob(["reference"], { type: "image/png" }));
      if (url.includes("/api/generation-status/"))
        return new Response("{}", { status: 404 });
      return new Response(
        JSON.stringify({ error: { code: "TEST", message: "test" } }),
        { status: 503 },
      );
    });
    vi.stubGlobal("fetch", fetcher);
    await new ApiImageProvider().generate({
      ...newStudent(),
      image: "blob:photo",
      career: "Bác sĩ",
      consent: true,
    });
    expect(fetcher.mock.calls.some(([url]) => url === "blob:photo")).toBe(true);
    expect(
      fetcher.mock.calls.filter(
        ([url]) =>
          url === "https://career-api.onrender.com/api/generate-career-image",
      ),
    ).toHaveLength(1);
  });
  it("Tên tệp an toàn và cấu hình độc lập", () => {
    expect(safeFilename("Đặng Minh / Anh:*?", "Bác sĩ")).toBe(
      "dang-minh-anh-bac-si",
    );
    expect(normalize("KỸ SƯ")).toBe("ky su");
    const a = newStudent(),
      b = newStudent();
    a.crop.zoom = 2;
    expect(b.crop.zoom).toBe(1);
    expect(a.id).not.toBe(b.id);
    expect(b.consent).toBe(false);
  });
  it("Chỉ một POST, không chuyển Mock khi thiếu key", async () => {
    const fetcher = vi.fn(async (url: string) => {
      if (url === "blob:photo")
        return new Response(new Blob(["reference"], { type: "image/png" }));
      if (url.startsWith("/api/generation-status/"))
        return new Response("{}", { status: 404 });
      return new Response(
        JSON.stringify({
          error: {
            code: "MISSING_API_KEY",
            message: "Điền WAVESPEED_API_KEY.",
          },
        }),
        { status: 503 },
      );
    });
    vi.stubGlobal("fetch", fetcher);
    expect(
      await new ApiImageProvider().generate({
        ...newStudent(),
        image: "blob:photo",
        career: "Bác sĩ",
        consent: true,
      }),
    ).toMatchObject({ ok: false, error: { code: "MISSING_API_KEY" } });
    const posts = fetcher.mock.calls.filter(
      ([url]) => url === "/api/generate-career-image",
    );
    expect(posts).toHaveLength(1);
    const options = (posts[0] as unknown as [string, RequestInit])[1];
    const form = options.body as FormData;
    expect(form.get("careerId")).toBe("doctor");
    expect(form.get("consent")).toBe("true");
    expect(new Headers(options.headers).has("Content-Type")).toBe(false);
  });
});
