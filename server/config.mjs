import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { WAVESPEED_MODEL } from "./wavespeed-service.mjs";
import { IMAGE_MODES } from "./image-modes.mjs";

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
function origins(value = "") {
  return [
    ...new Set(
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean)
        .map((origin) => {
          let url;
          try {
            url = new URL(origin);
          } catch {
            throw new Error(
              "ALLOWED_ORIGINS phải là danh sách URL đầy đủ, ngăn cách bằng dấu phẩy.",
            );
          }
          if (
            !["https:", "http:"].includes(url.protocol) ||
            url.username ||
            url.password ||
            url.pathname !== "/" ||
            url.search ||
            url.hash ||
            origin.includes("*")
          )
            throw new Error(
              "ALLOWED_ORIGINS chỉ nhận origin chính xác, không có đường dẫn hoặc ký tự *.",
            );
          return url.origin;
        }),
    ),
  ];
}
export function readConfig(env = process.env) {
  const provider = env.AI_PROVIDER || "mock";
  if (!["mock", "wavespeed"].includes(provider))
    throw new Error("AI_PROVIDER phải là mock hoặc wavespeed.");
  // AI_MODEL is retained for compatibility; each request selects an approved mode.
  if (
    env.AI_MODEL &&
    ![WAVESPEED_MODEL, IMAGE_MODES.fast.model].includes(env.AI_MODEL)
  )
    throw new Error(
      "AI_MODEL không hợp lệ. Chọn model trong hai chế độ được hỗ trợ.",
    );
  const model = WAVESPEED_MODEL;
  const unitPrice = Number(
    env.AI_STANDARD_PRICE_USD || IMAGE_MODES.standard.price,
  );
  const fastPrice = Number(env.AI_FAST_PRICE_USD || IMAGE_MODES.fast.price);
  if (!Number.isFinite(fastPrice) || fastPrice < 0)
    throw new Error("AI_FAST_PRICE_USD không hợp lệ.");
  if (unitPrice !== null && (!Number.isFinite(unitPrice) || unitPrice < 0))
    throw new Error("AI_STANDARD_PRICE_USD không hợp lệ.");
  const priceUnit = "image";
  const apiKeys = [
    env.WAVESPEED_API_KEY,
    env.WAVESPEED_API_KEY2,
    env.WAVESPEED_API_KEY3,
  ].map((v) => (v || "").trim());
  const initialBalances = [
    env.WAVESPEED_INITIAL_BALANCE ?? "0.577",
    env.WAVESPEED_INITIAL_BALANCE2 ?? "1",
    env.WAVESPEED_INITIAL_BALANCE3 ?? "1",
  ].map(Number);
  const creditThreshold = Number(env.WAVESPEED_CREDIT_THRESHOLD ?? "0.1");
  if (
    initialBalances.some((v) => !Number.isFinite(v) || v < 0) ||
    !Number.isFinite(creditThreshold) ||
    creditThreshold < 0
  )
    throw new Error("Cấu hình số dư WaveSpeed không hợp lệ.");
  const teacherAccessCode = env.TEACHER_ACCESS_CODE || "";
  if (
    teacherAccessCode &&
    (teacherAccessCode.length < 8 ||
      teacherAccessCode.length > 256 ||
      teacherAccessCode.trim() !== teacherAccessCode)
  )
    throw new Error(
      "TEACHER_ACCESS_CODE cần từ 8 đến 256 ký tự, không có khoảng trắng ở đầu/cuối.",
    );
  return {
    teacherAccessCode,
    // Render's public ingress appends the connecting client to X-Forwarded-For.
    // Direct/local access must not trust caller-supplied forwarding headers.
    trustProxyHops: number(
      env.TRUST_PROXY_HOPS,
      env.RENDER === "true" ? 1 : 0,
      0,
      5,
    ),
    provider,
    model,
    unitPrice,
    modePrices: { standard: unitPrice, fast: fastPrice },
    priceUnit,
    apiKey: apiKeys.find(Boolean) || "",
    apiKeys,
    initialBalances,
    creditThreshold,
    host:
      env.API_HOST ||
      (env.PORT || env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1"),
    port: number(env.PORT ?? env.API_PORT, 3001, 1, 65535),
    allowedOrigins: origins(env.ALLOWED_ORIGINS),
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
