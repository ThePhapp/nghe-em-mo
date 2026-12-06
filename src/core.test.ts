import { describe, expect, it, vi, afterEach } from "vitest";
import { normalize, safeFilename } from "./careers";
import { ApiImageProvider } from "./providers/ApiImageProvider";
import { newStudent } from "./types";
afterEach(() => vi.unstubAllGlobals());
describe("Frontend: cấu hình và gửi ảnh riêng tư", () => {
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
    expect(options.headers).toBeUndefined();
  });
});
