import { performance } from "node:perf_hooks";
import { createImageProvider } from "./providers.mjs";
import { prepareImage, normalizeResult } from "./image-processing.mjs";
import { resolveCareer, buildPrompt } from "./prompt-builder.mjs";
import { failure, providerError } from "./errors.mjs";
import { imageMode } from "./image-modes.mjs";

export function createGenerationController(
  config,
  {
    generate = createImageProvider(config),
    now = () => new Date(),
    credits,
  } = {},
) {
  const jobs = new Map(); // Opaque capability token -> phase only, no images, names or prompts.
  const records = []; // Bounded in-memory operational metrics, without identifying data.
  let active = false,
    day = "",
    attempts = 0;
  function clean() {
    for (const [key, job] of jobs)
      if (job.expires < Date.now()) jobs.delete(key);
  }
  function status(req, res) {
    clean();
    const job = jobs.get(req.params.token);
    return job && job.owner === req.teacherSession
      ? res.json({ phase: job.phase })
      : failure(
          res,
          404,
          "JOB_NOT_FOUND",
          "Phiên tạo ảnh đã kết thúc hoặc chưa bắt đầu.",
        );
  }
  async function handle(req, res) {
    clean();
    const mode = req.body?.mode ?? "standard";
    const selectedMode = imageMode(mode);
    if (!selectedMode)
      return failure(
        res,
        400,
        "INVALID_MODE",
        "Vui lòng chọn chế độ Standard hoặc Fast.",
      );
    const token = req.body?.requestToken;
    const career = resolveCareer(req.body?.careerId, req.body?.customCareer);
    if (!req.file)
      return failure(res, 400, "MISSING_IMAGE", "Vui lòng thêm ảnh học sinh.");
    if (!career)
      return failure(
        res,
        400,
        "INVALID_CAREER",
        "Vui lòng chọn nghề hợp lệ hoặc nhập nghề riêng tối đa 80 ký tự.",
      );
    if (typeof token !== "string" || !/^[a-f0-9-]{36}$/i.test(token))
      return failure(
        res,
        400,
        "INVALID_REQUEST",
        "Mã phiên tạo ảnh không hợp lệ.",
      );
    if (jobs.has(token))
      return failure(
        res,
        409,
        "DUPLICATE_REQUEST",
        "Yêu cầu này đã được tiếp nhận. Ứng dụng không tạo trùng ảnh.",
      );
    if (active)
      return failure(
        res,
        429,
        "SERVER_BUSY",
        "Máy chủ đang tạo ảnh cho học sinh khác. Vui lòng chờ.",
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
        "Đã đạt giới hạn tạo ảnh trong ngày.",
      );
    const job = {
      phase: "preparing",
      expires: Date.now() + 600000,
      owner: req.teacherSession,
    };
    jobs.set(token, job);
    active = true;
    const started = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs);
    const disconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.on("close", disconnect);
    let image;
    let lease;
    try {
      try {
        image = await prepareImage(req.file.buffer);
      } catch {
        job.phase = "error";
        return failure(
          res,
          400,
          "INVALID_IMAGE",
          "Ảnh bị hỏng, nhiều khung hình hoặc quá lớn để xử lý. Vui lòng chọn ảnh khác.",
        );
      }
      const onPhase = (phase) => {
        job.phase = phase;
      };
      if (controller.signal.aborted)
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      job.phase = "submitting";
      const cost = config.modePrices?.[mode] ?? selectedMode.price;
      if (config.provider !== "mock" && credits)
        lease = await credits.reserve(cost);
      if (controller.signal.aborted)
        throw Object.assign(new Error("Aborted"), { name: "AbortError" });
      attempts++;
      const result = await generate({
        apiKey: lease?.key,
        mode,
        image,
        mimeType: "image/png",
        career: career.name,
        prompt: buildPrompt(career),
        ratio: "1:1",
        signal: controller.signal,
        onPhase,
      });
      job.phase = "receiving";
      let png;
      try {
        png = await normalizeResult(result);
      } catch {
        throw Object.assign(new Error("Invalid output"), {
          code: "INVALID_PROVIDER_RESPONSE",
        });
      }
      const isMock = config.provider === "mock";
      lease?.settle(true);
      if (res.destroyed) return;
      const estimatedCostUsd = isMock
        ? 0
        : (config.modePrices?.[mode] ?? selectedMode.price);
      const metadata = {
        provider: config.provider,
        model: selectedMode.model,
        mode,
        isMock,
        elapsedMs: Math.round(performance.now() - started),
        estimatedCostUsd,
      };
      records.push({ ...metadata, status: "done", at: now().toISOString() });
      if (records.length > 100) records.shift();
      job.phase = "done";
      res.set(
        "X-Generation-Metadata",
        encodeURIComponent(JSON.stringify(metadata)),
      );
      res.type("image/png").send(png);
    } catch (error) {
      lease?.settle(false, error);
      job.phase = "error";
      records.push({
        provider: config.provider,
        model: selectedMode.model,
        mode,
        status: "error",
        elapsedMs: Math.round(performance.now() - started),
        at: now().toISOString(),
      });
      if (records.length > 100) records.shift();
      if (!res.destroyed) failure(res, ...providerError(error));
    } finally {
      lease?.settle(false);
      active = false;
      clearTimeout(timer);
      res.off("close", disconnect);
      job.expires = Date.now() + 86400000; // Deduplication token only, never image data.
      if (req.file) req.file.buffer = undefined;
      image = undefined;
    }
  }
  return { handle, status, records };
}
