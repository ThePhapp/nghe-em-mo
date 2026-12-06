import type { CareerImageInput, GenerationPhase } from "../types";
import { ApiImageProvider } from "./ApiImageProvider";
// Máy chủ chọn WaveSpeed hoặc Mock theo .env; không tự đổi nhà cung cấp khi có lỗi.
const provider = new ApiImageProvider();
export const generateCareerImage = (
  input: CareerImageInput,
  onProgress?: (phase: GenerationPhase) => void,
) => provider.generate(input, onProgress);
