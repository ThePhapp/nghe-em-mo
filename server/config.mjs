import dotenv from "dotenv";
import { fileURLToPath } from "node:url";

dotenv.config({
  path: fileURLToPath(new URL("../.env", import.meta.url)),
  quiet: true,
});

function number(value, fallback, min, max) {
  const parsed = Number(value ?? fallback);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max)
    throw new Error("Cấu hình số trong .env không hợp lệ.");
  return parsed;
}
export function readConfig(env = process.env) {
  const imageSize = env.GEMINI_IMAGE_SIZE || "1K";
  if (!["1K", "2K", "4K"].includes(imageSize))
    throw new Error("GEMINI_IMAGE_SIZE phải là 1K, 2K hoặc 4K.");
  return {
    apiKey: (env.GEMINI_API_KEY || "").trim(),
    model: env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1",
    imageSize,
    host: env.API_HOST || "127.0.0.1",
    port: number(env.API_PORT, 3001, 1, 65535),
    timeoutMs: number(env.GEMINI_TIMEOUT_MS, 180000, 1000, 600000),
    maxPerDay: number(env.MAX_GENERATIONS_PER_DAY, 100, 1, 10000),
  };
}
