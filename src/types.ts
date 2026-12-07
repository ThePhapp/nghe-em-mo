export type Age =
  "Giữ độ tuổi hiện tại" | "Phiên bản trưởng thành" | "Tự động phù hợp";
export type Style = "Ảnh chân thực" | "Minh họa" | "Hoạt hình";
export type Ratio = "1:1" | "4:5" | "9:16";
export interface Crop {
  zoom: number;
  rotation: number;
  x: number;
  y: number;
}
export const originalCrop: Crop = { zoom: 1, rotation: 0, x: 0, y: 0 };
export interface CareerImageInput {
  image: string;
  studentName: string;
  career: string;
  age: Age;
  style: Style;
  ratio: Ratio;
  background: string;
  instructions: string;
  crop: Crop;
  careerId?: string;
  mode?: "standard" | "quality";
}
export type GenerationPhase =
  | "preparing"
  | "uploading"
  | "submitting"
  | "queued"
  | "generating"
  | "receiving"
  | "done";
export interface GenerationMetadata {
  provider: string;
  model: string;
  isMock: boolean;
  elapsedMs: number;
  estimatedCostUsd: number | null;
  mode?: "standard" | "quality";
}
export type GenerationResult =
  | { ok: true; blob: Blob; metadata?: GenerationMetadata }
  | { ok: false; error: { code: string; message: string } };
export interface ImageProvider {
  generate(
    input: CareerImageInput,
    onProgress?: (phase: GenerationPhase) => void,
  ): Promise<GenerationResult>;
}
export interface Student extends Omit<CareerImageInput, "image"> {
  id: string;
  customCareer?: boolean;
  warnings?: string[];
  phase?: GenerationPhase;
  metadata?: GenerationMetadata;
  image?: string;
  result?: string;
  blob?: Blob;
  error?: string;
  status: "empty" | "ready" | "generating" | "done" | "error";
}
export const newStudent = (): Student => ({
  id: crypto.randomUUID(),
  studentName: "",
  career: "",
  mode: "standard",
  age: "Tự động phù hợp",
  style: "Ảnh chân thực",
  ratio: "1:1",
  background: "",
  instructions: "",
  crop: { ...originalCrop },
  status: "empty",
});
