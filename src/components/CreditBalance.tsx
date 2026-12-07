import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Coins, LoaderCircle, RefreshCw } from "lucide-react";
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
  async function read(refresh = false) {
    const response = await teacherFetch(
      refresh ? "/api/credits/refresh" : "/api/credits",
      { method: refresh ? "POST" : "GET", signal: AbortSignal.timeout(15000) },
    );
    const body = await response.json();
    if (!response.ok || !Array.isArray(body.slots)) throw new Error();
    if (hasTeacherSession()) {
      setData(body);
      setError("");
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
            {data?.slots.map((slot) => (
              <div
                className={`credit-slot ${slot.id === data.activeSlot ? "active" : ""}`}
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
                </div>
                <strong>{slot.configured ? money(slot.balance) : "—"}</strong>
              </div>
            ))}
            <p>
              Standard: khoảng {money(data?.prices?.standard ?? 0.06)}/ảnh ·
              Fast: khoảng {money(data?.prices?.fast ?? 0.02)}/ảnh. Tự chuyển
              tài khoản khi số dư thấp hơn {money(data?.threshold ?? 0.1)} hoặc
              không đủ chi phí lượt tiếp theo.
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
