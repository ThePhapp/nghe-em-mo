import { useEffect, useRef, useState } from "react";
import {
  Camera as CameraIcon,
  CheckCircle2,
  LoaderCircle,
  Send,
  Smartphone,
  Upload,
} from "lucide-react";
import { apiUrl } from "../services/api";
import { readPhoto } from "../image";
import { Camera } from "./Camera";

export function PhoneSender() {
  const token = window.location.hash.slice(1);
  const [state, setState] = useState<
    "checking" | "ready" | "sending" | "done" | "closed"
  >("checking");
  const [error, setError] = useState("");
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [camera, setCamera] = useState(false);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const previewRef = useRef("");
  const alive = useRef(true);
  const request = useRef<AbortController | undefined>(undefined);
  const headers = { "X-Photo-Transfer": token };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      URL.revokeObjectURL(previewRef.current);
      request.current?.abort();
    };
  }, []);
  async function check(signal?: AbortSignal) {
    if (!/^[a-f0-9]{64}$/.test(token)) {
      setState("closed");
      setError("Liên kết không hợp lệ. Hãy quét lại mã QR trên máy tính.");
      return;
    }
    setState("checking");
    setError("");
    try {
      const response = await fetch(apiUrl("/api/photo-transfer-info"), {
        headers,
        cache: "no-store",
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(70000)])
          : AbortSignal.timeout(70000),
      });
      const data = await response.json();
      if (signal?.aborted || !alive.current) return;
      if (!response.ok) {
        setState("closed");
        setError(data?.error?.message || "Phiên nhận ảnh đã đóng.");
      } else setState(data.status === "ready" ? "done" : "ready");
    } catch {
      if (signal?.aborted || !alive.current) return;
      setState("closed");
      setError(
        "Chưa kết nối được máy tính. Kiểm tra mạng hoặc nhờ giáo viên mở lại mã QR.",
      );
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => {
      controller.abort();
    };
  }, [token]);
  async function choose(photo?: File) {
    if (!photo) return;
    setLoading(true);
    setError("");
    try {
      const url = await readPhoto(photo);
      if (!alive.current) {
        URL.revokeObjectURL(url);
        return;
      }
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = url;
      setPreview(url);
      setFile(photo);
      setConsent(false);
    } catch (cause) {
      if (alive.current)
        setError(
          cause instanceof Error ? cause.message : "Không đọc được ảnh.",
        );
    } finally {
      if (alive.current) setLoading(false);
    }
  }
  async function send() {
    if (lock.current || !file || !consent) return;
    lock.current = true;
    setState("sending");
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 70000);
    const form = new FormData();
    form.append("image", file);
    form.append("consent", "true");
    try {
      const response = await fetch(apiUrl("/api/photo-transfer-upload"), {
        method: "POST",
        headers,
        body: form,
        signal: controller.signal,
        cache: "no-store",
      });
      const data = await response.json();
      if (!alive.current) return;
      if (!response.ok) {
        setState(response.status === 410 ? "closed" : "ready");
        setError(
          data?.error?.message || "Chưa gửi được ảnh. Vui lòng thử lại.",
        );
        return;
      }
      URL.revokeObjectURL(previewRef.current);
      previewRef.current = "";
      setPreview("");
      setFile(undefined);
      setState("done");
    } catch {
      if (alive.current) {
        setState("ready");
        setError(
          "Mất kết nối khi gửi ảnh. Kiểm tra trên máy tính trước khi gửi lại; ứng dụng không tự gửi lại ảnh.",
        );
      }
    } finally {
      clearTimeout(timer);
      lock.current = false;
      request.current = undefined;
    }
  }
  return (
    <main className="phone-sender">
      <div className="phone-sender-mark">
        <Smartphone size={30} />
      </div>
      <h1>Gửi ảnh lên máy tính</h1>
      <p>Hóa thân Nghề nghiệp</p>
      {state === "checking" ? (
        <p role="status">
          <LoaderCircle className="spin" />
          Đang kiểm tra phiên nhận ảnh…
        </p>
      ) : state === "done" ? (
        <div className="transfer-success" role="status">
          <CheckCircle2 size={52} />
          <h2>Đã gửi ảnh!</h2>
          <p>
            Giáo viên sẽ nhận ảnh trên máy tính để chọn nghề và tạo ảnh. Bạn có
            thể đóng trang này.
          </p>
        </div>
      ) : state === "closed" ? (
        <>
          <p className="error" role="alert">
            {error}
          </p>
          <button className="secondary" onClick={() => void check()}>
            Kiểm tra lại phiên
          </button>
        </>
      ) : (
        <>
          <input
            ref={input}
            type="file"
            hidden
            accept="image/jpeg,image/png,image/webp"
            aria-label="Chọn ảnh gửi lên máy tính"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="source-buttons">
            <button
              className="secondary"
              disabled={loading || state === "sending"}
              onClick={() => setCamera(true)}
            >
              <CameraIcon size={20} />
              Chụp ảnh
            </button>
            <button
              className="secondary"
              disabled={loading || state === "sending"}
              onClick={() => input.current?.click()}
            >
              <Upload size={20} />
              Chọn ảnh
            </button>
          </div>
          {preview && (
            <img
              className="phone-photo-preview"
              src={preview}
              alt="Ảnh sẽ gửi lên máy tính"
            />
          )}
          <small>
            JPG, PNG, WebP · Tối đa 10 MB · Nên dùng ảnh rõ mặt một người
          </small>
          <label className="consent-field">
            <input
              type="checkbox"
              checked={consent}
              disabled={state === "sending"}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              Tôi đã được phụ huynh/người giám hộ đồng ý sử dụng và gửi ảnh học
              sinh tới máy tính của giáo viên.
            </span>
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button
            className="primary"
            disabled={!file || !consent || loading || state === "sending"}
            onClick={() => void send()}
          >
            {state === "sending" ? (
              <LoaderCircle size={20} className="spin" />
            ) : (
              <Send size={20} />
            )}
            {state === "sending" ? "Đang gửi ảnh…" : "Gửi lên máy tính"}
          </button>
        </>
      )}
      <p className="privacy-small">
        Ảnh chỉ được giữ tạm để chuyển đến máy tính, không tự gọi AI và không
        lưu lâu dài.
      </p>
      {camera && (
        <Camera
          close={() => setCamera(false)}
          upload={() => {
            setCamera(false);
            input.current?.click();
          }}
          usePhoto={(photo) => {
            setCamera(false);
            void choose(photo);
          }}
        />
      )}
    </main>
  );
}
