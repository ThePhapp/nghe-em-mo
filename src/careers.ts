import data from "../shared/careers.json";
export interface Career {
  id: string;
  name: string;
  profession: string;
  outfit: string;
  accessories: string;
  environment: string;
  category: string;
  thumbnail: string;
  icon: string;
  description: string;
  color: string;
}
export const careers: Career[] = data.map((c) => ({
  ...c,
  description: `${c.name} · ${c.category}`,
  color: "#e4edff",
}));
export const categories = [...new Set(careers.map((c) => c.category))];
export const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
export function safeFilename(name: string, career: string) {
  return (
    `${normalize(name || "hoc-sinh")}-${normalize(career || "nghe-nghiep")}`
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 120) || "hoa-than-nghe-nghiep"
  );
}
