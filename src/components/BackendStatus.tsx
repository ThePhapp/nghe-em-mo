import { useEffect, useRef, useState } from "react";
import { LoaderCircle, Wifi, WifiOff } from "lucide-react";
import { apiUrl } from "../services/api";

type Status = "checking" | "connected" | "disconnected";
const labels: Record<Status, string> = {
  checking: "Đang kết nối",
  connected: "Đã kết nối",
  disconnected: "Mất kết nối",
};

export function BackendStatus() {
  const [status, setStatus] = useState<Status>("checking");
  const checkRef = useRef<() => void>(() => {});
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    async function check() {
      if (!alive || request || document.hidden) return;
      clearTimeout(timer);
      if (!navigator.onLine) {
        setStatus("disconnected");
        return;
      }
      const controller = new AbortController();
      request = controller;
      const deadline = setTimeout(() => controller.abort(), 10000);
      setStatus("checking");
      try {
        const response = await fetch(apiUrl("/api/ping"), {
          signal: controller.signal,
          cache: "no-store",
        });
        const data = response.ok ? await response.json() : null;
        if (alive && !document.hidden)
          setStatus(
            data?.ok === true && data.status === "ok"
              ? "connected"
              : "disconnected",
          );
      } catch {
        if (alive && !document.hidden) setStatus("disconnected");
      } finally {
        clearTimeout(deadline);
        request = undefined;
        if (alive && !document.hidden && navigator.onLine)
          timer = setTimeout(check, 30000);
      }
    }
    const offline = () => {
      clearTimeout(timer);
      request?.abort();
      setStatus("disconnected");
    };
    const visibility = () => {
      if (document.hidden) clearTimeout(timer);
      else void check();
    };
    const online = () => {
      void check();
    };
    checkRef.current = online;
    void check();
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      alive = false;
      clearTimeout(timer);
      request?.abort();
      checkRef.current = () => {};
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);
  const description = `Máy chủ: ${labels[status].toLowerCase()}. ${status === "disconnected" ? "Máy chủ có thể đang khởi động. " : ""}Bấm để kiểm tra lại. Trạng thái này không kiểm tra API key hoặc credit AI.`;
  return (
    <button
      type="button"
      className={`backend-status ${status}`}
      disabled={status === "checking"}
      aria-label={description}
      title={description}
      onClick={() => checkRef.current()}
    >
      {status === "checking" ? (
        <LoaderCircle size={18} className="spin" />
      ) : status === "connected" ? (
        <Wifi size={18} />
      ) : (
        <WifiOff size={18} />
      )}
      <span aria-live="polite">{labels[status]}</span>
    </button>
  );
}
