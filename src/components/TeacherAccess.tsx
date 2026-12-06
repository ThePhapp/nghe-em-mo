import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KeyRound, LockKeyhole, LoaderCircle } from "lucide-react";
import { Modal } from "./Modal";
import { apiUrl } from "../services/api";
import {
  hasTeacherSession,
  setTeacherSession,
  subscribeTeacherAccess,
  teacherFetch,
  teacherSession,
} from "../services/teacher-access";

export function useTeacherAccess(disabled: boolean) {
  const session = useSyncExternalStore(subscribeTeacherAccess, teacherSession);
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const resolver = useRef<((allowed: boolean) => void) | undefined>(undefined);
  const request = useRef<AbortController | undefined>(undefined);
  const loginLock = useRef(false);
  useEffect(() => {
    if (!hasTeacherSession()) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    // A Render restart or changed code invalidates restored tokens at the server.
    void teacherFetch("/api/teacher/session", { signal: controller.signal })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, []);
  useEffect(
    () => () => {
      request.current?.abort();
      resolver.current?.(false);
    },
    [],
  );
  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(
      () => setTeacherSession(),
      Math.max(0, session.expiresAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [session]);
  function finish(allowed: boolean) {
    request.current?.abort();
    setOpen(false);
    setCode("");
    setError("");
    resolver.current?.(allowed);
    resolver.current = undefined;
  }
  function ensureAccess(): Promise<boolean> {
    if (hasTeacherSession()) return Promise.resolve(true);
    setTeacherSession();
    setError("");
    setCode("");
    setOpen(true);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }
  async function login() {
    if (loginLock.current) return;
    loginLock.current = true;
    setPending(true);
    setError("");
    const controller = new AbortController();
    request.current = controller;
    const timer = setTimeout(() => controller.abort(), 70000);
    try {
      const response = await fetch(apiUrl("/api/teacher/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setCode("");
        setError(
          data?.error?.message ||
            "Chưa mở được phiên giáo viên. Vui lòng thử lại.",
        );
        return;
      }
      if (
        typeof data?.token !== "string" ||
        !/^[a-f0-9]{64}$/.test(data.token) ||
        !Number.isFinite(data.expiresAt) ||
        data.expiresAt <= Date.now()
      )
        throw new Error("Invalid session");
      setTeacherSession({ token: data.token, expiresAt: data.expiresAt });
      finish(true);
    } catch {
      if (request.current === controller)
        setError(
          "Chưa kết nối được máy chủ. Vui lòng kiểm tra mạng hoặc chờ máy chủ khởi động rồi thử lại.",
        );
    } finally {
      clearTimeout(timer);
      if (request.current === controller) request.current = undefined;
      loginLock.current = false;
      setPending(false);
    }
  }
  async function logout() {
    if (loginLock.current) return;
    loginLock.current = true;
    setPending(true);
    setError("");
    try {
      const response = await teacherFetch("/api/teacher/logout", {
        method: "POST",
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok && response.status !== 401) throw new Error();
      setTeacherSession();
    } catch {
      setError(
        "Chưa khóa được phiên trên máy chủ. Kiểm tra kết nối rồi bấm khóa lại.",
      );
      setOpen(true);
    } finally {
      loginLock.current = false;
      setPending(false);
    }
  }
  const accessControl = (
    <>
      <button
        className="teacher-access-button"
        disabled={disabled || pending}
        title={session ? "Khóa phiên giáo viên" : "Nhập mã giáo viên"}
        aria-label={session ? "Khóa phiên giáo viên" : "Nhập mã giáo viên"}
        onClick={() => (session ? void logout() : void ensureAccess())}
      >
        {session ? <LockKeyhole size={18} /> : <KeyRound size={18} />}
        <span>{session ? "Khóa lại" : "Mã giáo viên"}</span>
      </button>
      {open && (
        <Modal
          title={session ? "Phiên giáo viên" : "Mã truy cập giáo viên"}
          close={() => finish(false)}
        >
          {session ? (
            <>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="primary"
                disabled={pending}
                onClick={() =>
                  void logout().then(() => {
                    if (!hasTeacherSession()) finish(false);
                  })
                }
              >
                Khóa lại
              </button>
            </>
          ) : (
            <form
              className="teacher-access-form"
              onSubmit={(event) => {
                event.preventDefault();
                void login();
              }}
            >
              <p>
                Nhập mã do giáo viên quản lý để sử dụng chức năng tạo ảnh. Phiên
                có hiệu lực tối đa 24 giờ và được giữ khi tải lại trang trong
                cùng tab.
              </p>
              <label className="field">
                Mã giáo viên
                <input
                  type="password"
                  autoFocus
                  autoComplete="off"
                  required
                  maxLength={256}
                  value={code}
                  disabled={pending}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="Nhập mã truy cập"
                />
              </label>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
              <button
                className="primary"
                type="submit"
                disabled={pending || !code}
              >
                {pending ? (
                  <LoaderCircle size={18} className="spin" />
                ) : (
                  <KeyRound size={18} />
                )}
                {pending ? "Đang kiểm tra…" : "Mở quyền tạo ảnh"}
              </button>
            </form>
          )}
        </Modal>
      )}
    </>
  );
  return { ensureAccess, accessControl };
}
