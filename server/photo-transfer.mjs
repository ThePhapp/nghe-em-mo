import { createHash, randomBytes } from "node:crypto";
import { prepareImage } from "./image-processing.mjs";
import { failure } from "./errors.mjs";

const TTL = 5 * 60 * 1000;
const hash = (value) => createHash("sha256").update(value).digest("hex");
export function createPhotoTransfer({ transferNow = Date.now } = {}) {
  const entries = new Map();
  const tokens = new Map();
  let uploading = false;
  function remove(id) {
    const entry = entries.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    tokens.delete(entry.tokenHash);
    entry.image = undefined;
    entries.delete(id);
  }
  function clean() {
    for (const [id, entry] of entries)
      if (entry.expiresAt <= transferNow()) remove(id);
  }
  function missing(res) {
    return failure(
      res,
      410,
      "TRANSFER_CLOSED",
      "Phiên nhận ảnh đã hết hạn, đã nhận ảnh hoặc đã đóng. Hãy nhờ giáo viên tạo mã QR mới.",
    );
  }
  function owned(req, res, next) {
    clean();
    const entry = entries.get(req.params.id);
    if (!entry || entry.owner !== req.teacherSession) return missing(res);
    req.photoTransfer = entry;
    next();
  }
  function publicAccess(req, res, next) {
    clean();
    const token = req.get("X-Photo-Transfer") || "";
    const id = /^[a-f0-9]{64}$/.test(token)
      ? tokens.get(hash(token))
      : undefined;
    const entry = entries.get(id);
    if (!entry) return missing(res);
    req.photoTransfer = entry;
    next();
  }
  function create(req, res) {
    clean();
    const own = [...entries.values()].filter(
      (entry) => entry.owner === req.teacherSession,
    );
    if (entries.size >= 20 || own.length >= 3)
      return failure(
        res,
        429,
        "TRANSFER_LIMIT",
        "Có quá nhiều phiên nhận ảnh. Hãy đóng mã QR cũ hoặc chờ hết hạn.",
      );
    const id = randomBytes(16).toString("hex");
    const uploadToken = randomBytes(32).toString("hex");
    const entry = {
      id,
      tokenHash: hash(uploadToken),
      owner: req.teacherSession,
      expiresAt: Math.min(transferNow() + TTL, req.teacherExpiresAt),
      image: undefined,
      receiving: false,
    };
    entry.timer = setTimeout(
      () => remove(id),
      Math.max(1, entry.expiresAt - transferNow()),
    );
    entry.timer.unref();
    entries.set(id, entry);
    tokens.set(entry.tokenHash, id);
    res.status(201).json({ id, uploadToken, expiresAt: entry.expiresAt });
  }
  function status(req, res) {
    const entry = req.photoTransfer;
    res.json({
      status: entry.image ? "ready" : "waiting",
      expiresAt: entry.expiresAt,
    });
  }
  function reserve(req, res, next) {
    const entry = req.photoTransfer;
    if (entry.image || entry.receiving)
      return failure(
        res,
        409,
        "TRANSFER_ALREADY_USED",
        "Ảnh đã được gửi hoặc đang được tiếp nhận. Mỗi mã QR chỉ nhận một ảnh.",
      );
    if (uploading)
      return failure(
        res,
        429,
        "TRANSFER_BUSY",
        "Máy chủ đang nhận ảnh khác. Vui lòng chờ rồi bấm gửi lại.",
      );
    uploading = entry.receiving = true;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      uploading = entry.receiving = false;
    };
    res.once("finish", release);
    res.once("close", release);
    next();
  }
  async function upload(req, res) {
    const entry = req.photoTransfer;
    if (!req.file)
      return failure(
        res,
        400,
        "MISSING_IMAGE",
        "Vui lòng chụp hoặc chọn một ảnh.",
      );
    const input = req.file.buffer;
    req.file.buffer = undefined;
    if (req.body?.consent !== "true")
      return failure(
        res,
        403,
        "CONSENT_REQUIRED",
        "Cần xác nhận quyền sử dụng ảnh trước khi gửi.",
      );
    let image;
    try {
      image = await prepareImage(input);
    } catch {
      return failure(
        res,
        400,
        "INVALID_IMAGE",
        "Ảnh không hợp lệ. Hãy chọn ảnh JPG, PNG hoặc WebP rõ mặt.",
      );
    }
    clean();
    if (res.destroyed || !entries.has(entry.id))
      return res.destroyed ? undefined : missing(res);
    const storedBytes = [...entries.values()].reduce(
      (size, item) => size + (item.image?.length || 0),
      0,
    );
    if (storedBytes + image.length > 30 * 1024 * 1024)
      return failure(
        res,
        429,
        "TRANSFER_BUSY",
        "Bộ nhớ nhận ảnh đang đầy. Nhờ giáo viên nhận các ảnh trước rồi gửi lại.",
      );
    entry.image = image;
    res.json({ ok: true });
  }
  function image(req, res) {
    if (!req.photoTransfer.image)
      return failure(
        res,
        409,
        "TRANSFER_NOT_READY",
        "Chưa có ảnh được gửi từ điện thoại.",
      );
    res.type("image/png").send(req.photoTransfer.image);
  }
  function close(req, res) {
    remove(req.photoTransfer.id);
    res.json({ ok: true });
  }
  function closeOwner(req, _res, next) {
    for (const [id, entry] of entries)
      if (entry.owner === req.teacherSession) remove(id);
    next();
  }
  return {
    create,
    owned,
    publicAccess,
    status,
    reserve,
    upload,
    image,
    close,
    closeOwner,
  };
}
