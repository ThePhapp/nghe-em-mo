// Public backend origin only. API keys must never be prefixed with VITE_.
export function apiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  return base + path;
}
