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
}
export type GenerationResult =
  | { ok: true; blob: Blob }
  | { ok: false; error: { code: string; message: string } };
export interface ImageProvider {
  generate(input: CareerImageInput): Promise<GenerationResult>;
}
export interface Student extends Omit<CareerImageInput, "image"> {
  id: string;
  customCareer?: boolean;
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
  age: "Tự động phù hợp",
  style: "Ảnh chân thực",
  ratio: "4:5",
  background: "",
  instructions: "",
  crop: { ...originalCrop },
  status: "empty",
});
