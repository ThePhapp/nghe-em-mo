import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Coins, LoaderCircle, RefreshCw, LockKeyhole } from "lucide-react";
import {
  hasTeacherSession,
  subscribeTeacherAccess,
  teacherFetch,
  teacherSession,
} from "../services/teacher-access";
import { Modal } from "./Modal";

type Slot = {
  id: number;
  configured: boolean;
  duplicate: boolean;
  balance: number;
  source: string;
  invalid: boolean;
  error: string;
  locked?: boolean;
  lockedReason?: string;
};
type Balance = {
  isMock: boolean;
  busy: boolean;
  activeSlot: number | null;
  slots: Slot[];
  threshold: number;
  prices?: { standard: number; fast: number };
};
const money = (value: number) => "$" + value.toFixed(3);
export function CreditBalance({
  ensureAccess,
}: {
  ensureAccess: () => Promise<boolean>;
}) {
  const session = useSyncExternalStore(subscribeTeacherAccess, teacherSession);
  const [data, setData] = useState<Balance>();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function read(refresh = false, clearError = true) {
    const response = await teacherFetch(
      refresh ? "/api/credits/refresh" : "/api/credits",
      { method: refresh ? "POST" : "GET", signal: AbortSignal.timeout(15000) },
    );
    const body = await response.json();
    if (!response.ok || !Array.isArray(body.slots)) throw new Error();
    if (hasTeacherSession()) {
      setData(body);
      if (clearError) setError("");
    }
  }
  useEffect(() => {
    if (!session) {
      setData(undefined);
      setOpen(false);
      return;
    }
    let alive = true;
    const update = () => {
      if (alive && !document.hidden) void read().catch(() => {});
    };
    update();
    const timer = setInterval(update, 10000);
    window.addEventListener("career-credits-changed", update);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("career-credits-changed", update);
    };
  }, [session]);
  async function refresh(show = false) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    try {
      if (!(await ensureAccess())) return;
      if (show) setOpen(true);
      await read(true);
    } catch {
      setError(
        "Chưa cập nhật được số dư. Vui lòng kiểm tra kết nối rồi thử lại.",
      );
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  async function select(id: number) {
    if (lock.current) return;
    lock.current = true;
    setPending(true);
    setError("");
    let rejection = "";
    try {
      const response = await teacherFetch("/api/credits/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
        signal: AbortSignal.timeout(15000),
      });
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.slots)) {
        rejection =
          typeof body.error?.message === "string"
            ? body.error.message
            : "Chưa đổi được tài khoản API.";
        throw new Error(rejection);
      }
      if (hasTeacherSession()) setData(body);
    } catch {
      setError(
        rejection ||
          "Chưa đổi được tài khoản API. Vui lòng kiểm tra kết nối rồi thử lại.",
      );
      // Re-read only local state; never retry a selection or a paid generation.
      void read(false, false).catch(() => {});
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  const active = data?.slots.find((slot) => slot.id === data.activeSlot);
  return (
    <>
      <button
        className={`credit-balance-button ${active && active.balance < (data?.threshold ?? 0.1) ? "low" : ""}`}
        title="Số dư tạo ảnh"
        aria-label="Xem số dư tạo ảnh"
        disabled={pending}
        onClick={() => void refresh(true)}
      >
        {pending ? (
          <LoaderCircle size={17} className="spin" />
        ) : (
          <Coins size={17} />
        )}
        {data?.isMock
          ? "Miễn phí"
          : active
            ? `${active.source === "estimate" ? "≈ " : ""}${money(active.balance)}`
            : "Số dư"}
      </button>
      {open && (
        <Modal title="Số dư tạo ảnh" close={() => setOpen(false)}>
          <div className="credit-balance-panel">
            <p>
              {data?.isMock
                ? "Chế độ mô phỏng không trừ tiền."
                : "Số dư được đối chiếu với WaveSpeed trước mỗi lượt tạo. Sau khi tạo thành công, ứng dụng trừ chi phí ước tính theo model."}
            </p>
            {data?.slots.map((slot) => {
              const locked =
                slot.locked ??
                (!slot.configured ||
                  slot.invalid ||
                  slot.balance + 1e-8 < data.threshold);
              return (
                <div
                  className={`credit-slot ${slot.id === data.activeSlot ? "active" : ""} ${locked ? "locked" : ""}`}
                  key={slot.id}
                >
                  <div>
                    <strong>
                      API {slot.id}
                      {slot.id === data.activeSlot ? " · Đang dùng" : ""}
                    </strong>
                    <small>
                      {!slot.configured
                        ? slot.duplicate
                          ? "Trùng key khác"
                          : "Chưa cấu hình key"
                        : slot.invalid
                          ? "Key không hợp lệ"
                          : slot.source === "wavespeed"
                            ? "Số dư từ WaveSpeed"
                            : "Số dư ước tính"}
                    </small>
                    {slot.error && <small>{slot.error}</small>}
                    {locked && slot.configured && !slot.invalid && (
                      <small className="credit-lock-note">
                        <LockKeyhole size={12} />
                        {slot.lockedReason || "Đã khóa: số dư dưới ngưỡng"}
                      </small>
                    )}
                  </div>
                  <div className="credit-slot-actions">
                    <strong>
                      {slot.configured ? money(slot.balance) : "—"}
                    </strong>
                    <button
                      className="secondary"
                      aria-label={`Chọn API ${slot.id}`}
                      disabled={
                        pending ||
                        data.busy ||
                        locked ||
                        slot.id === data.activeSlot
                      }
                      onClick={() => void select(slot.id)}
                    >
                      {locked
                        ? "Đã khóa"
                        : slot.id === data.activeSlot
                          ? "Đang dùng"
                          : "Chọn"}
                    </button>
                  </div>
                </div>
              );
            })}
            <p>
              Standard: khoảng {money(data?.prices?.standard ?? 0.06)}/ảnh ·
              Fast: khoảng {money(data?.prices?.fast ?? 0.02)}/ảnh. Tự chuyển
              tài khoản khi số dư thấp hơn {money(data?.threshold ?? 0.1)} hoặc
              không đủ chi phí lượt tiếp theo. Có thể chọn API khác tại đây; API
              dưới ngưỡng sẽ bị khóa cho đến khi cập nhật được số dư đủ tiền.
            </p>
            {data?.busy && (
              <p>Đang tạo ảnh: giữ nguyên tài khoản cho lượt này.</p>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button
              className="secondary"
              disabled={pending || data?.busy}
              onClick={() => void refresh()}
            >
              <RefreshCw size={16} />
              Cập nhật số dư thực
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
