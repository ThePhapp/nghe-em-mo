import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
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
