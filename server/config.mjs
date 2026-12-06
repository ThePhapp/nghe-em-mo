import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { WAVESPEED_MODEL } from "./wavespeed-service.mjs";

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
  const provider = env.AI_PROVIDER || "mock";
  if (!["mock", "wavespeed"].includes(provider))
    throw new Error("AI_PROVIDER phải là mock hoặc wavespeed.");
  const model = env.AI_MODEL || WAVESPEED_MODEL;
  if (model !== WAVESPEED_MODEL)
    throw new Error("AI_MODEL phải là " + WAVESPEED_MODEL);
  const unitPrice = Number(env.AI_UNIT_PRICE_USD || "0.012");
  if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0))
    throw new Error("AI_UNIT_PRICE_USD không hợp lệ.");
  const priceUnit = "image";
  return {
    provider,
    model,
    unitPrice,
    priceUnit,
    apiKey: (env.WAVESPEED_API_KEY || "").trim(),
    host: env.API_HOST || "127.0.0.1",
    port: number(env.API_PORT, 3001, 1, 65535),
    timeoutMs: number(env.AI_TIMEOUT, 120000, 1000, 600000),
    maxImageSize: number(
      env.MAX_IMAGE_SIZE,
      10 * 1024 * 1024,
      1024,
      20 * 1024 * 1024,
    ),
    maxPerDay: number(env.MAX_GENERATIONS_PER_DAY, 100, 1, 10000),
  };
}
