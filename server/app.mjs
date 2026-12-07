import express from "express";
import multer from "multer";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { failure } from "./errors.mjs";
import { createGenerationController } from "./generation-controller.mjs";
import { createTeacherAccess } from "./teacher-access.mjs";
import { createPhotoTransfer } from "./photo-transfer.mjs";
import { createCreditPool } from "./credit-pool.mjs";

export function createApp(config, dependencies = {}) {
  const app = express();
  app.set("trust proxy", config.trustProxyHops || false);
  app.disable("x-powered-by");
  // Public liveness endpoint for external schedulers. No AI calls or session data.
  // Keep outside browser-origin checks: cron-job.org sends server-to-server requests.
  app.get("/api/ping", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    // Only public liveness data. Allow the Vercel frontend to check Render directly.
    res.set("Access-Control-Allow-Origin", "*");
    res.json({ ok: true, status: "ok" });
  });
  const credits =
    dependencies.credits ||
    createCreditPool(config, dependencies.creditDependencies);
  const controller = createGenerationController(config, {
    ...dependencies,
    credits:
      dependencies.generate && !dependencies.credits ? undefined : credits,
  });
  const access = createTeacherAccess(config, dependencies);
  const transfer = createPhotoTransfer(dependencies);
  app.locals.generationRecords = controller.records;
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxImageSize,
      files: 1,
      fields: 5,
      fieldSize: 1024,
      parts: 6,
    },
    fileFilter(_req, file, callback) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
        callback(
          Object.assign(new Error("Invalid type"), {
            code: "INVALID_IMAGE_TYPE",
          }),
        );
      } else callback(null, true);
    },
  });
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.vary("Origin");
    const origin = req.get("origin");
    let sameOrigin = false;
    if (origin) {
      try {
        const url = new URL(origin);
        if (
          url.origin !== origin ||
          !["https:", "http:"].includes(url.protocol)
        )
          throw new Error();
        sameOrigin = url.host === req.get("host");
      } catch {
        return failure(
          res,
          403,
          "INVALID_ORIGIN",
          "Nguồn yêu cầu không hợp lệ.",
        );
      }
      if (!sameOrigin && !(config.allowedOrigins || []).includes(origin))
        return failure(
          res,
          403,
          "INVALID_ORIGIN",
          "Tên miền này chưa được phép kết nối máy chủ AI.",
        );
      res.set("Access-Control-Allow-Origin", origin);
      res.set("Access-Control-Expose-Headers", "X-Generation-Metadata");
    }
    if (req.get("sec-fetch-site") === "cross-site" && !origin)
      return failure(res, 403, "INVALID_ORIGIN", "Nguồn yêu cầu không hợp lệ.");
    if (req.method === "OPTIONS") {
      res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.set(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Photo-Transfer",
      );
      res.set("Access-Control-Max-Age", "600");
      return res.sendStatus(204);
    }
    next();
  });
  app.get("/api/health", (_req, res) =>
    res.json({
      ready: config.provider === "mock" || !!config.apiKey,
      provider: config.provider,
      model: config.model,
      isMock: config.provider === "mock",
      maxImageSize: config.maxImageSize,
      timeoutMs: config.timeoutMs,
    }),
  );
  app.post(
    "/api/teacher/login",
    access.configured,
    express.json({ limit: "2kb" }),
    access.login,
  );
  app.get("/api/teacher/session", access.requireSession, (req, res) =>
    res.json({ expiresAt: req.teacherExpiresAt }),
  );
  app.get("/api/credits", access.requireSession, (_req, res) =>
    res.json(credits.snapshot()),
  );
  app.post("/api/credits/refresh", access.requireSession, async (_req, res) =>
    res.json(await credits.refresh()),
  );
  app.post(
    "/api/credits/select",
    access.requireSession,
    express.json({ limit: "1kb" }),
    (req, res) => {
      try {
        res.json(credits.select(req.body?.id));
      } catch (error) {
        failure(
          res,
          error.status || 500,
          error.code || "API_SELECTION_FAILED",
          error.status ? error.message : "Chưa đổi được tài khoản API.",
        );
      }
    },
  );
  app.post(
    "/api/teacher/logout",
    access.requireSession,
    transfer.closeOwner,
    access.logout,
  );
  app.post("/api/photo-transfers", access.requireSession, transfer.create);
  app.get(
    "/api/photo-transfers/:id",
    access.requireSession,
    transfer.owned,
    transfer.status,
  );
  app.get(
    "/api/photo-transfers/:id/image",
    access.requireSession,
    transfer.owned,
    transfer.image,
  );
  app.post(
    "/api/photo-transfers/:id/close",
    access.requireSession,
    transfer.owned,
    transfer.close,
  );
  app.get("/api/photo-transfer-info", transfer.publicAccess, transfer.status);
  app.post(
    "/api/photo-transfer-upload",
    transfer.publicAccess,
    transfer.reserve,
    upload.single("image"),
    transfer.upload,
  );
  app.get(
    "/api/generation-status/:token",
    access.requireSession,
    controller.status,
  );
  app.post(
    "/api/generate-career-image",
    access.requireSession,
    (req, res, next) => {
      if (config.provider !== "mock" && !config.apiKey)
        return failure(
          res,
          503,
          "MISSING_API_KEY",
          "Chưa có API key. Điền WAVESPEED_API_KEY trong .env rồi khởi động lại; hoặc chọn AI_PROVIDER=mock để thử không tính phí.",
        );
      next();
    },
    upload.single("image"),
    controller.handle,
  );
  app.use("/api", (_req, res) =>
    failure(res, 404, "NOT_FOUND", "Không tìm thấy chức năng được yêu cầu."),
  );
  const dist = fileURLToPath(new URL("../dist/", import.meta.url));
  if (existsSync(dist)) {
    app.use(express.static(dist, { dotfiles: "deny" }));
    app.get("/", (_req, res) => res.sendFile(dist + "/index.html"));
  }
  app.use((error, _req, res, _next) => {
    if (
      error.type === "entity.parse.failed" ||
      error.type === "entity.too.large"
    )
      return failure(
        res,
        400,
        "INVALID_ACCESS_REQUEST",
        "Dữ liệu mã giáo viên không hợp lệ.",
      );
    if (error.code === "LIMIT_FILE_SIZE")
      return failure(
        res,
        413,
        "IMAGE_TOO_LARGE",
        "Ảnh vượt quá giới hạn dung lượng của máy chủ.",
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
