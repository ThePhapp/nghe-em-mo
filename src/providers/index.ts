import type { CareerImageInput } from "../types";
import { DemoImageProvider } from "./DemoImageProvider";
// Thay bằng ApiImageProvider khi đã xây dựng endpoint máy chủ; không đưa khóa API vào frontend.
const provider = new DemoImageProvider();
export const generateCareerImage = (input: CareerImageInput) =>
  provider.generate(input);
