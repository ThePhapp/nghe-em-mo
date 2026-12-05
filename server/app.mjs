import express from "express";
import multer from "multer";
import sharp from "sharp";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createGeminiGenerator } from "./gemini.mjs";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const types = new Set(["image/jpeg", "image/png", "image/webp"]);
const ratios = new Set(["1:1", "4:5", "9:16"]);
function failure(res, status, code, message) {
  return res.status(status).json({ ok: false, error: { code, message } });
}
function upstreamError(error) {
  if (error.code === "NO_IMAGE_RETURNED")
    return [
      422,
      error.code,
      "Google không trả về ảnh. Vui lòng thử ảnh rõ mặt hoặc nghề khác.",
    ];
  const status = Number(
    error.status ?? error.statusCode ?? error.response?.status,
  );
  if (status === 401 || status === 403)
    return [
      502,
      "GEMINI_ACCESS_DENIED",
      "API key chưa hợp lệ hoặc project chưa được cấp quyền/thanh toán. Kiểm tra Google AI Studio và .env rồi khởi động lại máy chủ.",
    ];
  if (status === 429)
    return [
      429,
      "GEMINI_QUOTA_EXCEEDED",
      "Google đã giới hạn lượt tạo hoặc hết hạn mức thanh toán. Vui lòng kiểm tra quota và số dư trong AI Studio.",
    ];
  if (status === 404)
    return [
      502,
      "GEMINI_MODEL_UNAVAILABLE",
      "Tài khoản chưa truy cập được Nano Banana 2.1 hoặc mã mô hình không hợp lệ. Kiểm tra GEMINI_IMAGE_MODEL trong .env.",
    ];
  if (status === 400)
    return [
      422,
      "GEMINI_REQUEST_REJECTED",
      "Google không chấp nhận yêu cầu này. Hãy kiểm tra ảnh đầu vào và nghề nghiệp rồi thử lại.",
    ];
  if (/timeout|abort/i.test(error.name || ""))
    return [
      504,
      "GEMINI_TIMEOUT",
      "Tạo ảnh mất quá lâu hoặc đã bị ngắt. Yêu cầu đã gửi có thể vẫn được Google tính phí; ứng dụng không tự động gửi lại.",
    ];
  return [
    502,
    "GEMINI_UNAVAILABLE",
    "Chưa kết nối được Google hoặc dịch vụ tạm thời gặp lỗi. Vui lòng kiểm tra mạng rồi thử lại.",
  ];
}

export function createApp(
  config,
  { generate = createGeminiGenerator(config), now = () => new Date() } = {},
) {
  const app = express();
  app.disable("x-powered-by");
  let active = false;
  let day = "";
  let attempts = 0;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_BYTES,
      files: 1,
      fields: 2,
      fieldSize: 1024,
      parts: 3,
    },
    fileFilter(_req, file, callback) {
      if (!types.has(file.mimetype)) {
        const error = new Error("Chỉ nhận ảnh JPG, PNG hoặc WebP.");
        error.code = "INVALID_IMAGE_TYPE";
        callback(error);
      } else callback(null, true);
    },
  });

  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.json({
      ready: !!config.apiKey,
      model: config.model,
      imageSize: config.imageSize,
    }),
  );
  app.post(
    "/api/generate-career-image",
    (req, res, next) => {
      const origin = req.get("origin");
      try {
        if (origin && new URL(origin).host !== req.get("host"))
          return failure(
            res,
            403,
            "INVALID_ORIGIN",
            "Chỉ cho phép tạo ảnh từ trang ứng dụng này.",
          );
      } catch {
        return failure(
          res,
          403,
          "INVALID_ORIGIN",
          "Nguồn yêu cầu không hợp lệ.",
        );
      }
      if (req.get("sec-fetch-site") === "cross-site")
        return failure(
          res,
          403,
          "INVALID_ORIGIN",
          "Nguồn yêu cầu không hợp lệ.",
        );
      if (!config.apiKey)
        return failure(
          res,
          503,
          "MISSING_API_KEY",
          "Chưa có API key. Điền GEMINI_API_KEY trong file .env rồi khởi động lại ứng dụng.",
        );
      next();
    },
    upload.single("image"),
    async (req, res) => {
      const career =
        typeof req.body?.career === "string" ? req.body.career.trim() : "";
      const ratio = req.body?.ratio || "4:5";
      if (!req.file)
        return failure(
          res,
          400,
          "MISSING_IMAGE",
          "Vui lòng thêm ảnh học sinh.",
        );
      if (!career || career.length > 80 || /[\x00-\x1f\x7f]/.test(career))
        return failure(
          res,
          400,
          "INVALID_CAREER",
          "Nghề nghiệp phải có từ 1 đến 80 ký tự và không chứa ký tự điều khiển.",
        );
      if (!ratios.has(ratio))
        return failure(res, 400, "INVALID_RATIO", "Tỉ lệ ảnh không hợp lệ.");
      if (active)
        return failure(
          res,
          429,
          "SERVER_BUSY",
          "Máy chủ đang tạo ảnh cho học sinh khác. Vui lòng đợi hoàn tất.",
        );
      const today = now().toISOString().slice(0, 10);
      if (day !== today) {
        day = today;
        attempts = 0;
      }
      if (attempts >= config.maxPerDay)
        return failure(
          res,
          429,
          "DAILY_LIMIT_REACHED",
          "Đã đạt giới hạn tạo ảnh trong ngày của ứng dụng. Vui lòng thử vào ngày mai hoặc điều chỉnh giới hạn trên máy chủ.",
        );
      active = true;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.timeoutMs);
      const disconnected = () => {
        if (!res.writableEnded) controller.abort();
      };
      res.on("close", disconnected);
      let image;
      try {
        try {
          const metadata = await sharp(req.file.buffer, {
            limitInputPixels: MAX_PIXELS,
            animated: false,
          }).metadata();
          if (
            !["jpeg", "png", "webp"].includes(metadata.format) ||
            (metadata.pages || 1) > 1
          )
            return failure(
              res,
              400,
              "INVALID_IMAGE",
              "Vui lòng dùng ảnh JPG, PNG hoặc WebP tĩnh hợp lệ.",
            );
          image = await sharp(req.file.buffer, { limitInputPixels: MAX_PIXELS })
            .rotate()
            .resize({
              width: 2048,
              height: 2048,
              fit: "inside",
              withoutEnlargement: true,
            })
            .png()
            .toBuffer();
        } catch {
          return failure(
            res,
            400,
            "INVALID_IMAGE",
            "Ảnh bị hỏng hoặc quá lớn để xử lý. Vui lòng chọn ảnh khác.",
          );
        }
        if (controller.signal.aborted)
          return failure(
            res,
            504,
            "GEMINI_TIMEOUT",
            "Xử lý ảnh đã hết thời gian chờ. Vui lòng thử ảnh nhỏ hơn.",
          );
        attempts++;
        let output;
        try {
          output = await generate({
            image,
            mimeType: "image/png",
            career,
            ratio,
            signal: controller.signal,
          });
        } catch (error) {
          if (!res.destroyed) failure(res, ...upstreamError(error));
          return;
        }
        if (res.destroyed) return;
        // Chuẩn hóa kết quả thành PNG thật, bỏ metadata; không ghi ảnh ra ổ đĩa.
        let png;
        try {
          png = await sharp(output, { limitInputPixels: MAX_PIXELS })
            .png()
            .toBuffer();
        } catch {
          return failure(
            res,
            502,
            "INVALID_AI_IMAGE",
            "Google trả về dữ liệu ảnh không đọc được. Vui lòng thử lại.",
          );
        }
        res.type("image/png").send(png);
      } finally {
        clearTimeout(timer);
        res.off("close", disconnected);
        active = false;
        if (req.file) req.file.buffer = undefined;
        image = undefined;
      }
    },
  );

  app.use("/api", (_req, res) =>
    failure(res, 404, "NOT_FOUND", "Không tìm thấy chức năng được yêu cầu."),
  );
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist, { dotfiles: "deny" }));
    app.get("/", (_req, res) => res.sendFile(`${dist}/index.html`));
  }
  app.use((error, _req, res, _next) => {
    if (error.code === "LIMIT_FILE_SIZE")
      return failure(
        res,
        413,
        "IMAGE_TOO_LARGE",
        "Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.",
      );
    if (error.code === "INVALID_IMAGE_TYPE")
      return failure(res, 400, error.code, "Chỉ nhận ảnh JPG, PNG hoặc WebP.");
    if (
      error instanceof multer.MulterError ||
      error.message === "Unexpected end of form"
    )
      return failure(
        res,
        400,
        "INVALID_UPLOAD",
        "Dữ liệu tải ảnh không hợp lệ. Vui lòng chọn một ảnh và thử lại.",
      );
    return failure(
      res,
      500,
      "SERVER_ERROR",
      "Máy chủ chưa xử lý được yêu cầu. Vui lòng thử lại.",
    );
  });
  return app;
}
