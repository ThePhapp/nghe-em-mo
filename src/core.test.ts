import { describe, expect, it } from "vitest";
import { normalize, safeFilename } from "./careers";
import { ApiImageProvider } from "./providers/ApiImageProvider";
import { newStudent } from "./types";
describe("Tên tệp và cấu hình riêng tư", () => {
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
  it("API chưa kết nối trả lỗi có cấu trúc", async () => {
    const result = await new ApiImageProvider().generate({
      ...newStudent(),
      image: "unused",
    });
    expect(result).toMatchObject({
      ok: false,
      error: { code: "API_NOT_CONNECTED" },
    });
  });
});
