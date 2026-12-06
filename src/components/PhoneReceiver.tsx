import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Copy, LoaderCircle, Smartphone } from "lucide-react";
import { Modal } from "./Modal";
import { teacherFetch } from "../services/teacher-access";

export type PhotoTransfer = {
  id: string;
  uploadToken: string;
  expiresAt: number;
  studentId: string;
};
export function PhoneReceiver({
  transfer,
  visible,
  hide,
  close,
  receive,
}: {
  transfer: PhotoTransfer;
  visible: boolean;
  hide: () => void;
  close: () => void;
  receive: (file: File) => Promise<boolean>;
}) {
  const [qr, setQr] = useState("");
  const [message, setMessage] = useState("Đang chờ ảnh từ điện thoại…");
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(() =>
    Math.max(0, transfer.expiresAt - Date.now()),
  );
  const [copied, setCopied] = useState(false);
  const receiveRef = useRef(receive);
  receiveRef.current = receive;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!visible && Date.now() >= transfer.expiresAt) closeRef.current();
  }, [visible, transfer.expiresAt]);
  const url = `${window.location.origin}${window.location.pathname}?gui-anh=1#${transfer.uploadToken}`;
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(
    window.location.hostname,
  );
  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(url, {
      width: 300,
      margin: 4,
      errorCorrectionLevel: "M",
    })
      .then((image) => {
        if (alive) setQr(image);
      })
      .catch(() => {
        if (alive) setError("Chưa tạo được mã QR. Hãy đóng và mở lại phiên.");
      });
    return () => {
      alive = false;
    };
  }, [url]);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    const clock = setInterval(() => {
      const remaining = Math.max(0, transfer.expiresAt - Date.now());
      setRemaining(remaining);
      if (!remaining && !visibleRef.current) closeRef.current();
    }, 1000);
    async function poll() {
      if (!alive || Date.now() >= transfer.expiresAt) return;
      try {
        const response = await teacherFetch(
          `/api/photo-transfers/${transfer.id}`,
          {
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          },
        );
        const data = await response.json();
        if (!alive) return;
        if (!response.ok) {
          setError(
            data?.error?.message ||
              "Phiên nhận ảnh không còn hoạt động. Hãy đóng và tạo mã mới.",
          );
          if (!visibleRef.current) closeRef.current();
          return;
        }
        if (data.status === "ready") {
          setMessage("Đang nhận ảnh từ điện thoại…");
          const image = await teacherFetch(
            `/api/photo-transfers/${transfer.id}/image`,
            {
              signal: AbortSignal.any([
                controller.signal,
                AbortSignal.timeout(20000),
              ]),
            },
          );
          if (!image.ok) throw new Error();
          const file = new File([await image.blob()], "anh-tu-dien-thoai.png", {
            type: "image/png",
          });
          if (!alive) return;
          if (await receiveRef.current(file)) return;
          throw new Error();
        }
        setError("");
      } catch {
        if (!alive) return;
        setError("Chưa nhận được ảnh. Đang kiểm tra lại kết nối…");
      }
      if (alive) timer = setTimeout(poll, 1500);
    }
    const leaving = () => {
      void teacherFetch(`/api/photo-transfers/${transfer.id}/close`, {
        method: "POST",
        keepalive: true,
      }).catch(() => {});
    };
    void poll();
    window.addEventListener("pagehide", leaving);
    return () => {
      alive = false;
      controller.abort();
      clearTimeout(timer);
      clearInterval(clock);
      window.removeEventListener("pagehide", leaving);
    };
  }, [transfer.id, transfer.expiresAt]);
  // Keep this component mounted and polling when only the QR dialog is hidden.
  if (!visible) return null;
  const seconds = Math.ceil(remaining / 1000);
  return (
    <Modal title="Nhận ảnh từ điện thoại" close={hide}>
      <div className="phone-receiver">
        <p>
          Dùng điện thoại quét mã QR, chụp hoặc chọn ảnh rồi bấm gửi. Ảnh sẽ
          xuất hiện tại học sinh đang chọn.
        </p>
        {remaining > 0 ? (
          <>
            {qr ? (
              <img
                className="transfer-qr"
                src={qr}
                alt="Mã QR gửi ảnh từ điện thoại"
              />
            ) : (
              <LoaderCircle className="spin" size={32} />
            )}
            <p role="status">
              <Smartphone size={18} />
              {message}
            </p>
            <strong>
              Còn {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}
            </strong>
            <small>Mỗi mã nhận một ảnh · Không tự tạo ảnh AI</small>
            {local && (
              <p className="transfer-warning">
                Đang chạy trên localhost: điện thoại không truy cập được địa chỉ
                này. Dùng bản web đã deploy HTTPS hoặc địa chỉ mạng có thể truy
                cập từ điện thoại.
              </p>
            )}
            <div className="transfer-actions">
              <button
                className="secondary"
                onClick={() => {
                  if (!navigator.clipboard) {
                    setError(
                      "Trình duyệt chưa hỗ trợ sao chép. Hãy quét mã QR hoặc mở trang gửi ảnh.",
                    );
                    return;
                  }
                  void navigator.clipboard
                    .writeText(url)
                    .then(() => setCopied(true))
                    .catch(() =>
                      setError(
                        "Không sao chép được. Hãy quét mã QR hoặc mở trang gửi ảnh.",
                      ),
                    );
                }}
              >
                <Copy size={16} />
                {copied ? "Đã sao chép" : "Sao chép liên kết"}
              </button>
              <a href={url} target="_blank" rel="noopener noreferrer">
                Mở trang gửi ảnh
              </a>
            </div>
          </>
        ) : (
          <p className="error" role="alert">
            Mã QR đã hết hạn. Đóng khung này rồi tạo mã mới.
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <small>Dấu × chỉ ẩn khung; phiên vẫn nhận ảnh đến khi hết hạn.</small>
        <button className="secondary" onClick={close}>
          Đóng phiên nhận ảnh
        </button>
      </div>
    </Modal>
  );
}
