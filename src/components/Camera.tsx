import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera as CameraIcon,
  SwitchCamera,
  Check,
  RotateCcw,
  Upload,
} from "lucide-react";
import { Modal } from "./Modal";
import { toBlob } from "../image";
export function cameraError(error: unknown): string {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Bạn chưa cho phép dùng camera. Hãy cấp quyền camera trong trình duyệt hoặc chọn Tải ảnh lên.";
  if (name === "NotFoundError" || name === "OverconstrainedError")
    return "Không tìm thấy camera trên thiết bị này. Bạn vẫn có thể tải ảnh lên.";
  if (name === "NotReadableError" || name === "AbortError")
    return "Camera đang bận hoặc chưa thể khởi động. Hãy đóng ứng dụng khác đang dùng camera rồi thử lại.";
  return error instanceof Error
    ? error.message
    : "Không mở được camera. Bạn có thể tải ảnh lên.";
}
export function Camera({
  close,
  usePhoto,
  upload,
}: {
  close: () => void;
  usePhoto: (file: File) => void;
  upload: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const request = useRef(0);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [shot, setShot] = useState<Blob>();
  const [preview, setPreview] = useState("");
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const stop = useCallback(() => {
    ++request.current;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
  }, []);
  const exit = useCallback(() => {
    stop();
    close();
  }, [stop, close]);
  useEffect(() => {
    let alive = true;
    stop();
    const token = request.current;
    setBusy(true);
    setError("");
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia)
          throw new Error(
            "Camera cần kết nối HTTPS hoặc localhost và trình duyệt hỗ trợ. Bạn có thể chọn Tải ảnh lên.",
          );
        const media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: deviceId
            ? { deviceId: { exact: deviceId } }
            : {
                facingMode: { ideal: facing },
                width: { ideal: 1600 },
                height: { ideal: 1200 },
              },
        });
        if (!alive || token !== request.current) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }
        stream.current = media;
        if (video.current) {
          video.current.srcObject = media;
          await video.current.play();
        }
        const available = await navigator.mediaDevices.enumerateDevices();
        if (alive) setDevices(available.filter((d) => d.kind === "videoinput"));
      } catch (e) {
        if (alive && token === request.current) {
          stop();
          setError(cameraError(e));
        }
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
      stop();
    };
  }, [facing, deviceId, stop]);
  useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "hidden") exit();
    };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", exit);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", exit);
    };
  }, [exit]);
  useEffect(() => {
    if (!shot) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(shot);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [shot]);
  async function capture() {
    try {
      const v = video.current;
      if (!v?.videoWidth)
        throw new Error("Camera chưa sẵn sàng. Vui lòng đợi một chút.");
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext("2d")!.drawImage(v, 0, 0);
      setShot(await toBlob(canvas));
    } catch (e) {
      setError(cameraError(e));
    }
  }
  return (
    <Modal title="Chụp ảnh học sinh" close={exit}>
      <p className="muted">
        Đặt khuôn mặt ở giữa khung hình, tại nơi đủ ánh sáng.
      </p>
      <div className="camera-stage">
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          className={shot ? "invisible" : ""}
        />
        {preview && <img src={preview} alt="Ảnh vừa chụp" />}
        {busy && <span>Đang mở camera…</span>}
        {!shot && !error && !busy && <div className="face-guide" />}
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {devices.length > 1 && !shot && (
        <label className="field">
          Chọn camera
          <select
            value={
              deviceId ||
              stream.current?.getVideoTracks()[0]?.getSettings().deviceId ||
              ""
            }
            onChange={(e) => setDeviceId(e.target.value)}
          >
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || `Camera ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="button-row">
        {shot ? (
          <>
            <button className="secondary" onClick={() => setShot(undefined)}>
              <RotateCcw size={18} /> Chụp lại
            </button>
            <button
              className="primary"
              onClick={() => {
                stop();
                usePhoto(
                  new File([shot], "anh-chup.png", { type: "image/png" }),
                );
              }}
            >
              <Check size={18} /> Dùng ảnh này
            </button>
          </>
        ) : (
          <>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                setDeviceId("");
                setFacing(facing === "user" ? "environment" : "user");
              }}
            >
              <SwitchCamera size={18} /> Trước / sau
            </button>
            <button
              className="primary"
              disabled={busy || !!error}
              onClick={capture}
            >
              <CameraIcon size={18} /> Chụp
            </button>
          </>
        )}
        <button
          className="secondary"
          onClick={() => {
            stop();
            upload();
          }}
        >
          <Upload size={17} /> Tải ảnh lên
        </button>
        <button className="text-button" onClick={exit}>
          Đóng camera
        </button>
      </div>
      <p className="privacy-small">
        Ảnh chụp chỉ được giữ trong phiên trình duyệt này.
      </p>
    </Modal>
  );
}
