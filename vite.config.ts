import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  if (env.VITE_API_BASE_URL) {
    const url = new URL(env.VITE_API_BASE_URL.trim());
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))
    )
      throw new Error(
        "VITE_API_BASE_URL phải là origin HTTPS của backend, không thêm /api; HTTP chỉ dùng cho localhost.",
      );
  }
  const proxy = {
    "/api": {
      target: `http://127.0.0.1:${env.API_PORT || 3001}`,
      changeOrigin: false,
      timeout: 650000,
      proxyTimeout: 650000,
    },
  };
  return {
    plugins: [react()],
    server: { host: "0.0.0.0", proxy },
    preview: { host: "0.0.0.0", proxy },
  };
});
