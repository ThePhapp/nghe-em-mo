import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { failure } from "./errors.mjs";

const digest = (value) => createHash("sha256").update(value).digest();
const SESSION_MS = 24 * 60 * 60 * 1000;
const WINDOW_MS = 15 * 60 * 1000;

export function createTeacherAccess(config, { authNow = Date.now } = {}) {
  const code = config.teacherAccessCode || "";
  const expected = digest(code);
  const sessions = new Map(); // Only token hashes, no photos or access codes.
  const failures = new Map();
  let globalWindow = { count: 0, expires: 0 };
  function clean() {
    const now = authNow();
    for (const [key, entry] of sessions)
      if (entry.expiresAt <= now) sessions.delete(key);
    for (const [key, entry] of failures)
      if (entry.expires <= now) failures.delete(key);
    if (globalWindow.expires <= now)
      globalWindow = { count: 0, expires: now + WINDOW_MS };
  }
  function configured(_req, res, next) {
    if (!code)
      return failure(
        res,
        503,
        "TEACHER_ACCESS_NOT_CONFIGURED",
        "Chưa cấu hình mã giáo viên. Hãy đặt TEACHER_ACCESS_CODE ở máy chủ rồi khởi động lại.",
      );
    next();
  }
  function requireSession(req, res, next) {
    return configured(req, res, () => {
      clean();
      const authorization = req.get("authorization") || "";
      const token = /^Bearer ([a-f0-9]{64})$/.exec(authorization)?.[1];
      const key = token ? digest(token).toString("hex") : "";
      if (!sessions.has(key))
        return failure(
          res,
          401,
          "TEACHER_AUTH_REQUIRED",
          "Vui lòng nhập mã giáo viên để tạo ảnh. Phiên truy cập có thể đã hết hạn.",
        );
      req.teacherSession = key;
      req.teacherExpiresAt = sessions.get(key).expiresAt;
      next();
    });
  }
  function login(req, res) {
    clean();
    // Do not trust client-supplied X-Forwarded-For to bypass the limiter.
    const network = req.socket.remoteAddress || "unknown";
    const entry = failures.get(network);
    if (
      (entry?.count || 0) >= 10 ||
      globalWindow.count >= 30 ||
      sessions.size >= 256
    ) {
      const retry = Math.max(
        1,
        Math.ceil(
          ((entry?.expires || globalWindow.expires) - authNow()) / 1000,
        ),
      );
      res.set("Retry-After", String(retry));
      return failure(
        res,
        429,
        "TEACHER_LOGIN_LIMIT",
        "Đã nhập sai quá nhiều lần hoặc có quá nhiều phiên. Vui lòng chờ 15 phút rồi thử lại.",
      );
    }
    const supplied = req.body?.code;
    const valid =
      typeof supplied === "string" &&
      supplied.length <= 256 &&
      timingSafeEqual(expected, digest(supplied));
    if (!valid) {
      globalWindow.count++;
      // Bounded state even when the service is contacted from many addresses.
      if (failures.size < 1024 || entry)
        failures.set(network, {
          count: (entry?.count || 0) + 1,
          expires: entry?.expires || authNow() + WINDOW_MS,
        });
      return failure(
        res,
        401,
        "INVALID_TEACHER_CODE",
        "Mã giáo viên chưa đúng. Vui lòng kiểm tra lại.",
      );
    }
    const token = randomBytes(32).toString("hex");
    const expiresAt = authNow() + SESSION_MS;
    sessions.set(digest(token).toString("hex"), { expiresAt });
    return res.json({ token, expiresAt });
  }
  function logout(req, res) {
    sessions.delete(req.teacherSession);
    res.json({ ok: true });
  }
  return { configured, requireSession, login, logout };
}
