import { describe, expect, it, vi, afterEach } from "vitest";
import { normalize, safeFilename } from "./careers";
import { ApiImageProvider } from "./providers/ApiImageProvider";
import { newStudent } from "./types";
describe("Tên tệp và cấu hình riêng tư", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("Chuẩn hóa tên tiếng Việt và bỏ ký tự không an toàn", () => {
    expect(safeFilename("Đặng Minh / Anh:*?", "Bác sĩ")).toBe(
      "dang-minh-anh-bac-si",
    );
    expect(normalize("KỸ SƯ")).toBe("ky su");
    expect(safeFilename("", "")).toBe("hoc-sinh-nghe-nghiep");
  });
  it("Tạo cấu hình độc lập và mặc định độ tuổi tự động", () => {
    const a = newStudent();
    const b = newStudent();
    a.crop.zoom = 2;
    expect(a.id).not.toBe(b.id);
    expect(b.crop.zoom).toBe(1);
    expect(b.age).toBe("Tự động phù hợp");
  });
  it("Thiếu khóa trả lỗi máy chủ rõ ràng và không tự tạo ảnh Canvas", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(new Blob(["reference"], { type: "image/png" })),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: false,
            error: { code: "MISSING_API_KEY", message: "Chưa có API key." },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetcher);
    const result = await new ApiImageProvider().generate({
      ...newStudent(),
      image: "unused",
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "MISSING_API_KEY" },
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, options] = fetcher.mock.calls[1];
    expect(url).toBe("/api/generate-career-image");
    expect(options.body.get("image")).toBeInstanceOf(File);
    expect(options.headers).toBeUndefined();
  });
});
