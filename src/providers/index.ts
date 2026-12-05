import type { CareerImageInput } from "../types";
import { ApiImageProvider } from "./ApiImageProvider";
// Máy chủ gọi Nano Banana 2.1; không tự chuyển sang Canvas khi AI lỗi hoặc thiếu khóa.
const provider = new ApiImageProvider();
export const generateCareerImage = (input: CareerImageInput) =>
  provider.generate(input);
