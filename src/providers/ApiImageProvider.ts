import type {
  CareerImageInput,
  GenerationResult,
  ImageProvider,
} from "../types";
/** Khi triển khai: gửi ảnh tới máy chủ của ứng dụng; khóa API chỉ nằm trên máy chủ. */
export class ApiImageProvider implements ImageProvider {
  async generate(_input: CareerImageInput): Promise<GenerationResult> {
    return {
      ok: false,
      error: {
        code: "API_NOT_CONNECTED",
        message:
          "Chưa kết nối dịch vụ tạo ảnh AI. Vui lòng dùng bộ tạo thẻ minh họa.",
      },
    };
  }
}
