import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  ImagePlus,
  Camera as CameraIcon,
  Upload,
  WandSparkles,
  Download,
  ShieldCheck,
  Check,
  X,
  Trash2,
  Crop,
  LoaderCircle,
  UserRound,
  Info,
  CheckCircle2,
  Smartphone,
} from "lucide-react";
import type { Student } from "./types";
import { newStudent, originalCrop } from "./types";
import { careers, safeFilename } from "./careers";
import { readPhoto, download } from "./image";
import { generateCareerImage } from "./providers";
import { CropEditor } from "./components/CropEditor";
import { Camera } from "./components/Camera";
import JSZip from "jszip";
import { inspectPhoto } from "./services/image-quality";
import { apiUrl } from "./services/api";
import { BackendStatus } from "./components/BackendStatus";
import { useTeacherAccess } from "./components/TeacherAccess";
import { hasTeacherSession } from "./services/teacher-access";
import { teacherFetch } from "./services/teacher-access";
import { PhoneReceiver } from "./components/PhoneReceiver";
import type { PhotoTransfer } from "./components/PhoneReceiver";
import { Modal } from "./components/Modal";

const phaseText = {
  preparing: "Đang chuẩn bị ảnh của bạn…",
  uploading: "Đang tải ảnh tham chiếu…",
  submitting: "Đang gửi yêu cầu tạo ảnh…",
  queued: "Đang chờ WaveSpeed xử lý…",
  generating: "AI đang tạo hình ảnh nghề nghiệp…",
  receiving: "Đang nhận kết quả…",
  done: "Hoàn thành!",
};

const statusText = {
  empty: "Chưa có ảnh",
  ready: "Sẵn sàng",
  generating: "Đang tạo",
  done: "Hoàn thành",
  error: "Cần kiểm tra",
};
export default function App() {
  const [students, setStudents] = useState<Student[]>(() => [newStudent()]);
  const [activeId, setActiveId] = useState("");
  const [camera, setCamera] = useState<string>();
  const [cropId, setCropId] = useState<string>();
  const [toast, setToast] = useState("");
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
  }>();
  const [zipBusy, setZipBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [transfer, setTransfer] = useState<PhotoTransfer>();
  const [uploadMenu, setUploadMenu] = useState<string>();
  const [openingTransfer, setOpeningTransfer] = useState(false);
  const transferLock = useRef(false);
  const [service, setService] = useState<{ isMock: boolean; ready: boolean }>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(apiUrl("/api/health"), {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : undefined))
      .then((data) => {
        if (data && typeof data.isMock === "boolean") setService(data);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const input = useRef<HTMLInputElement>(null);
  const targetUpload = useRef("");
  const current = useRef(students);
  current.current = students;
  const generationLock = useRef(false);
  const mounted = useRef(true);
  const resources = useRef(new Set<string>());
  const selected = students.find((s) => s.id === activeId) || students[0];
  const selectedIndex = students.findIndex((s) => s.id === selected?.id);
  const done = students.filter((s) => s.result && s.blob);
  const busy = !!progress || openingTransfer;
  const { ensureAccess, accessControl } = useTeacherAccess(busy);
  const hold = useCallback((url: string) => {
    resources.current.add(url);
    return url;
  }, []);
  const release = useCallback((url?: string) => {
    if (url) {
      URL.revokeObjectURL(url);
      resources.current.delete(url);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    const urls = resources.current;
    return () => {
      mounted.current = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 5000);
    return () => clearTimeout(timer);
  }, [toast]);
  function change(id: string, patch: Partial<Student>, invalidate = true) {
    setStudents((list) =>
      list.map((s) => {
        if (s.id !== id) return s;
        if (invalidate) release(s.result);
        const updated = { ...s, ...patch };
        return invalidate
          ? {
              ...updated,
              result: undefined,
              blob: undefined,
              metadata: undefined,
              phase: undefined,
              error: undefined,
              status:
                updated.image && updated.career.trim() ? "ready" : "empty",
            }
          : updated;
      }),
    );
  }
  function add() {
    if (generationLock.current) return;
    const s = newStudent();
    setStudents((list) => [...list, s]);
    setActiveId(s.id);
  }
  function remove(id: string) {
    if (generationLock.current) return;
    const s = current.current.find((s) => s.id === id);
    release(s?.image);
    release(s?.result);
    setStudents((list) => list.filter((s) => s.id !== id));
    setToast("Đã xóa học sinh khỏi phiên làm việc.");
  }
  function chooseUpload(id: string) {
    targetUpload.current = id;
    input.current?.click();
  }
  async function openTransfer(studentId: string) {
    if (transferLock.current || generationLock.current) return;
    transferLock.current = true;
    setOpeningTransfer(true);
    try {
      if (!(await ensureAccess())) return;
      if (!current.current.some((student) => student.id === studentId)) return;
      const response = await teacherFetch("/api/photo-transfers", {
        method: "POST",
        signal: AbortSignal.timeout(70000),
      });
      const data = await response.json();
      if (!response.ok) {
        setToast(data?.error?.message || "Chưa mở được phiên nhận ảnh.");
        return;
      }
      if (
        !/^[a-f0-9]{32}$/.test(data.id) ||
        !/^[a-f0-9]{64}$/.test(data.uploadToken) ||
        !Number.isFinite(data.expiresAt)
      ) {
        setToast("Máy chủ trả phiên nhận ảnh không hợp lệ.");
        return;
      }
      if (mounted.current) setTransfer({ ...data, studentId });
    } catch {
      if (mounted.current)
        setToast(
          "Chưa kết nối được máy chủ để nhận ảnh. Kiểm tra mạng hoặc chờ máy chủ khởi động rồi thử lại.",
        );
    } finally {
      transferLock.current = false;
      if (mounted.current) setOpeningTransfer(false);
    }
  }
  function closeTransfer() {
    if (transfer)
      void teacherFetch(`/api/photo-transfers/${transfer.id}/close`, {
        method: "POST",
        keepalive: true,
      }).catch(() => {});
    setTransfer(undefined);
  }
  async function receive(files: FileList | File[], id: string) {
    const items = Array.from(files);
    if (!items.length || generationLock.current) return false;
    let received = false;
    for (let i = 0; i < items.length; i++) {
      let studentId = id;
      if (i > 0) {
        const student = newStudent();
        studentId = student.id;
        setStudents((list) => [...list, student]);
      }
      try {
        const url = await readPhoto(items[i]);
        if (!mounted.current) {
          URL.revokeObjectURL(url);
          return false;
        }
        hold(url);
        const old = current.current.find((s) => s.id === studentId);
        release(old?.image);
        change(studentId, {
          image: url,
          crop: { ...originalCrop },
          consent: false,
          warnings: undefined,
        });
        received = true;
        void inspectPhoto(url)
          .then(({ warnings }) => {
            if (
              mounted.current &&
              current.current.find((s) => s.id === studentId)?.image === url
            )
              change(studentId, { warnings }, false);
          })
          .catch(() => {});
      } catch (e) {
        change(
          studentId,
          {
            error: e instanceof Error ? e.message : "Không thể đọc ảnh.",
            status: "error",
          },
          false,
        );
      }
    }
    return received;
  }
  async function generate(student: Student) {
    if (!student.image || !student.career.trim()) {
      change(
        student.id,
        {
          status: "error",
          error: !student.image
            ? "Vui lòng thêm ảnh học sinh trước khi tạo."
            : "Vui lòng chọn hoặc nhập nghề nghiệp.",
        },
        false,
      );
      return false;
    }
    if (!student.consent) {
      change(
        student.id,
        {
          status: "error",
          error:
            "Vui lòng xác nhận đã được phụ huynh/người giám hộ đồng ý sử dụng ảnh.",
        },
        false,
      );
      return false;
    }
    release(student.result);
    change(
      student.id,
      {
        status: "generating",
        error: undefined,
        result: undefined,
        blob: undefined,
        metadata: undefined,
        phase: "preparing",
      },
      false,
    );
    try {
      const result = await generateCareerImage(
        {
          ...student,
          image: student.image,
          career: student.career.trim(),
        },
        (phase) => {
          if (mounted.current) change(student.id, { phase }, false);
        },
      );
      if (!mounted.current) return false;
      if (!result.ok) {
        change(
          student.id,
          { status: "error", error: result.error.message },
          false,
        );
        return false;
      }
      const url = hold(URL.createObjectURL(result.blob));
      change(
        student.id,
        {
          status: "done",
          result: url,
          blob: result.blob,
          metadata: result.metadata,
        },
        false,
      );
      return true;
    } catch {
      change(
        student.id,
        { status: "error", error: "Không thể tạo ảnh. Vui lòng thử lại." },
        false,
      );
      return false;
    }
  }
  async function run(all: boolean) {
    if (generationLock.current) return;
    generationLock.current = true;
    const queue = all ? [...current.current] : selected ? [selected] : [];
    let count = 0;
    try {
      if (!(await ensureAccess())) return;
      for (let i = 0; i < queue.length; i++) {
        if (!mounted.current) break;
        if (!hasTeacherSession()) break;
        setProgress({ current: i + 1, total: queue.length });
        if (await generate(queue[i])) count++;
      }
      if (mounted.current)
        setToast(
          count
            ? `Đã tạo ${count}/${queue.length} thẻ ảnh. Bạn có thể tải ảnh ngay!`
            : "Chưa tạo được ảnh. Vui lòng kiểm tra thông báo tại từng học sinh.",
        );
    } finally {
      generationLock.current = false;
      if (mounted.current) setProgress(undefined);
    }
  }
  async function zip() {
    setZipBusy(true);
    try {
      const archive = new JSZip();
      done.forEach((s, i) =>
        archive.file(
          `${safeFilename(`hoc-sinh-${students.findIndex((item) => item.id === s.id) + 1}`, s.career)}.png`,
          s.blob!,
        ),
      );
      download(
        await archive.generateAsync({ type: "blob" }),
        "hoa-than-nghe-nghiep.zip",
      );
      setToast(`Đã tải ${done.length} ảnh trong tệp ZIP.`);
    } catch {
      setToast(
        "Không thể tạo tệp ZIP. Vui lòng thử lại hoặc tải từng ảnh PNG.",
      );
    } finally {
      setZipBusy(false);
    }
  }
  const cameraClose = useCallback(() => setCamera(undefined), []);
  const career = careers.find((c) => c.name === selected?.career);
  const cropStudent = students.find((s) => s.id === cropId);
  function focusStudent(id: string) {
    setActiveId(id);
  }
  return (
    <div className="app-shell">
      <input
        ref={input}
        type="file"
        disabled={busy}
        accept="image/jpeg,image/png,image/webp"
        multiple
        hidden
        aria-label="Chọn ảnh học sinh"
        onChange={(e) => {
          if (e.target.files) {
            const id = targetUpload.current || selected?.id;
            targetUpload.current = "";
            if (id) void receive(e.target.files, id);
          }
          e.target.value = "";
        }}
      />
      <header className="page-header">
        <div className="brand-mark">
          <Sparkles size={24} />
        </div>
        <div className="brand-copy">
          <h1>Hóa thân Nghề nghiệp</h1>
          <p>Thêm ảnh, chọn nghề và cùng em khám phá ước mơ.</p>
        </div>
        <BackendStatus />
        {accessControl}
      </header>
      <main>
        <div className="workspace-toolbar">
          <div className="student-tabs" aria-label="Danh sách học sinh">
            {students.map((s, i) => (
              <div
                key={s.id}
                className={`student-tab ${selected?.id === s.id ? "selected" : ""}`}
              >
                <button onClick={() => focusStudent(s.id)}>
                  <span className={`student-dot ${s.status}`}>
                    {s.status === "done" ? (
                      <Check size={14} />
                    ) : (
                      <UserRound size={14} />
                    )}
                  </span>
                  Học sinh {i + 1}
                  {s.status === "error" && <span className="error-dot" />}
                </button>
                <button
                  className="tab-delete"
                  disabled={busy}
                  aria-label={`Xóa học sinh ${i + 1}`}
                  onClick={() => remove(s.id)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
          </div>
          <button
            className="secondary add-student"
            disabled={busy}
            onClick={add}
          >
            <Plus size={18} /> Thêm học sinh
          </button>
        </div>
        {selected ? (
          <div className="editor-layout">
            <section className="settings-panel">
              <fieldset disabled={busy}>
                <div className="section-heading">
                  <h2>
                    <span className="step-number">1</span> Ảnh học sinh
                  </h2>
                  <span className={`status ${selected.status}`}>
                    {selected.status === "empty" && selected.image
                      ? "Chọn nghề để tiếp tục"
                      : statusText[selected.status]}
                  </span>
                </div>
                <div className="source-buttons">
                  <button
                    className="secondary"
                    disabled={openingTransfer}
                    onClick={() => setUploadMenu(selected.id)}
                  >
                    {openingTransfer ? (
                      <LoaderCircle className="spin" size={18} />
                    ) : (
                      <Upload size={18} />
                    )}{" "}
                    Tải ảnh lên
                  </button>
                  <button
                    className="secondary"
                    onClick={() => setCamera(selected.id)}
                  >
                    <CameraIcon size={18} /> Chụp ảnh
                  </button>
                </div>
                {selected.image ? (
                  <div className="uploaded-photo">
                    <img src={selected.image} alt="Ảnh gốc học sinh" />
                    <div>
                      <strong>Ảnh của em đã sẵn sàng</strong>
                      <div className="photo-actions">
                        <button
                          className="text-button"
                          onClick={() => setCropId(selected.id)}
                        >
                          <Crop size={16} /> Cắt / chỉnh ảnh
                        </button>
                        <button
                          className="text-button"
                          onClick={() => chooseUpload(selected.id)}
                        >
                          Đổi ảnh
                        </button>
                        <button
                          className="icon-button"
                          aria-label="Xóa ảnh"
                          onClick={() => {
                            release(selected.image);
                            change(selected.id, {
                              image: undefined,
                              consent: false,
                              warnings: undefined,
                              crop: { ...originalCrop },
                            });
                          }}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    className={`dropzone ${drag ? "dragging" : ""}`}
                    onClick={() => chooseUpload(selected.id)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDrag(true);
                    }}
                    onDragLeave={() => setDrag(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDrag(false);
                      void receive(e.dataTransfer.files, selected.id);
                    }}
                  >
                    <span className="upload-symbol">
                      <ImagePlus size={30} />
                    </span>
                    <strong>Kéo thả ảnh vào đây hoặc chọn ảnh</strong>
                    <small>JPG, PNG, WebP · Tối đa 10 MB/ảnh</small>
                    <small>Có thể chọn nhiều ảnh cùng lúc</small>
                  </button>
                )}
                <div className="section-heading career-heading">
                  <h2>
                    <span className="step-number">2</span> Chọn nghề nghiệp
                  </h2>
                </div>
                <select
                  className="career-select"
                  aria-label="Chọn nghề nghiệp"
                  value={selected.customCareer ? "other" : selected.career}
                  onChange={(e) =>
                    change(selected.id, {
                      career: e.target.value === "other" ? "" : e.target.value,
                      customCareer: e.target.value === "other",
                    })
                  }
                >
                  <option value="" disabled>
                    Chọn nghề em yêu thích
                  </option>
                  {careers.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.icon} {c.name}
                    </option>
                  ))}
                  <option value="other">Nghề khác…</option>
                </select>
                {selected.customCareer && (
                  <label className="field">
                    Hoặc nhập nghề em mơ ước
                    <input
                      maxLength={80}
                      autoFocus
                      placeholder="Ví dụ: Nhà bảo tồn động vật"
                      value={selected.career}
                      onChange={(e) =>
                        change(selected.id, { career: e.target.value })
                      }
                    />
                  </label>
                )}
                {selected.career && (
                  <p className="career-description">
                    {career?.description ||
                      `Khám phá ước mơ trở thành ${selected.career}.`}
                  </p>
                )}
              </fieldset>
              {!!selected.warnings?.length && (
                <details className="quality-note">
                  <summary>
                    Gợi ý để ảnh rõ hơn ({selected.warnings.length})
                  </summary>
                  <ul>
                    {selected.warnings.map((warning) => (
                      <li key={warning}>{warning}</li>
                    ))}
                  </ul>
                </details>
              )}
              <label className="consent-field">
                <input
                  type="checkbox"
                  checked={!!selected.consent}
                  disabled={busy}
                  onChange={(e) =>
                    change(selected.id, { consent: e.target.checked }, false)
                  }
                />
                <span>
                  Tôi đã được phụ huynh/người giám hộ đồng ý sử dụng ảnh
                  {service?.isMock
                    ? " trong phiên thử nghiệm."
                    : " và gửi ảnh tới dịch vụ AI để tạo ảnh."}
                </span>
              </label>
              {service?.isMock && (
                <p className="mode-note">
                  MOCK · Thử miễn phí, chưa thay trang phục hoặc bối cảnh bằng
                  AI.
                </p>
              )}
              {selected.status === "generating" && (
                <p className="generation-info" role="status">
                  {phaseText[selected.phase || "preparing"]}
                </p>
              )}
              {selected.metadata && (
                <p className="generation-info">
                  {selected.metadata.isMock
                    ? "Ảnh mô phỏng (MOCK)"
                    : "Đã tạo ảnh AI"}{" "}
                  ·{" "}
                  {(selected.metadata.elapsedMs / 1000).toLocaleString("vi-VN")}{" "}
                  giây · Ước tính{" "}
                  {selected.metadata.estimatedCostUsd?.toLocaleString("vi-VN", {
                    maximumFractionDigits: 4,
                  }) ?? "chưa rõ"}{" "}
                  USD
                </p>
              )}
              {selected.error && (
                <p role="alert" className="error">
                  <Info size={17} />
                  {selected.error}
                </p>
              )}
              <button
                className="primary generate-button"
                disabled={busy}
                onClick={() => void run(false)}
              >
                {selected.status === "generating" ? (
                  <LoaderCircle className="spin" size={20} />
                ) : (
                  <WandSparkles size={20} />
                )}{" "}
                {selected.result ? "Tạo lại ảnh" : "Tạo ảnh"}
              </button>
              {selected.result && (
                <button
                  className="secondary download-result"
                  onClick={() =>
                    download(
                      selected.blob!,
                      `${safeFilename(`hoc-sinh-${selectedIndex + 1}`, selected.career)}.png`,
                    )
                  }
                >
                  <Download size={18} />
                  Tải ảnh PNG
                </button>
              )}
            </section>
            <section
              className={`preview-panel ${selected.result ? "has-result" : ""}`}
              aria-label="Ảnh kết quả"
            >
              {selected.result ? (
                <img
                  className="result-image"
                  src={selected.result}
                  alt={`Thẻ minh họa nghề ${selected.career}`}
                />
              ) : (
                <div
                  className="empty-preview"
                  role="status"
                  aria-label={
                    selected.status === "generating"
                      ? "Đang tạo ảnh"
                      : "Chưa có ảnh kết quả"
                  }
                >
                  {selected.status === "generating" ? (
                    <LoaderCircle size={44} className="spin" />
                  ) : (
                    <ImagePlus size={52} strokeWidth={1.3} />
                  )}
                </div>
              )}
            </section>
          </div>
        ) : (
          <section className="empty-students">
            <UserRound size={40} />
            <h2>Bắt đầu với một học sinh</h2>
            <button className="primary" onClick={add}>
              <Plus size={18} />
              Thêm học sinh
            </button>
          </section>
        )}
        <div className="batch-bar">
          <div>
            <strong>
              {progress
                ? `Đang tạo ${progress.current}/${progress.total} học sinh`
                : `${done.length}/${students.length} thẻ ảnh đã hoàn thành`}
            </strong>
            {progress && (
              <progress value={progress.current - 1} max={progress.total} />
            )}
          </div>
          <div className="batch-actions">
            <button
              className="secondary"
              disabled={!done.length || zipBusy || busy}
              onClick={() => void zip()}
            >
              {zipBusy ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <Download size={18} />
              )}
              Tải tất cả dạng ZIP
            </button>
            <button
              className="primary"
              disabled={!students.length || busy}
              onClick={() => void run(true)}
            >
              {busy ? (
                <LoaderCircle size={18} className="spin" />
              ) : (
                <Sparkles size={18} />
              )}
              Tạo tất cả
            </button>
          </div>
        </div>
        <footer>
          <p>
            <ShieldCheck size={16} />
            {service?.isMock
              ? "Mock Mode xử lý ảnh trong bộ nhớ của máy chủ ứng dụng, không gửi tới dịch vụ AI."
              : "Khi bấm tạo, ảnh được gửi qua máy chủ đến WaveSpeed AI. Ứng dụng không lưu ảnh lâu dài; chính sách lưu giữ của nhà cung cấp vẫn áp dụng."}
          </p>
          <p>
            Chỉ sử dụng ảnh học sinh khi đã được phụ huynh/người giám hộ đồng ý.
          </p>
        </footer>
      </main>
      {camera && (
        <Camera
          close={cameraClose}
          upload={() => {
            const id = camera;
            setCamera(undefined);
            chooseUpload(id);
          }}
          usePhoto={(file) => {
            const id = camera;
            setCamera(undefined);
            void receive([file], id);
          }}
        />
      )}
      {transfer && (
        <PhoneReceiver
          transfer={transfer}
          close={closeTransfer}
          receive={async (file) => {
            if (
              !current.current.some(
                (student) => student.id === transfer.studentId,
              )
            ) {
              closeTransfer();
              return false;
            }
            const received = await receive([file], transfer.studentId);
            if (received) {
              setActiveId(transfer.studentId);
              closeTransfer();
              setToast(
                "Đã nhận ảnh từ điện thoại. Chọn nghề và xác nhận quyền sử dụng ảnh để tạo.",
              );
            }
            return received;
          }}
        />
      )}
      {uploadMenu && (
        <Modal title="Tải ảnh lên" close={() => setUploadMenu(undefined)}>
          <div className="upload-methods">
            <button
              className="secondary"
              onClick={() => {
                const id = uploadMenu;
                setUploadMenu(undefined);
                chooseUpload(id);
              }}
            >
              <Upload size={22} />
              <span>
                Tải lên từ máy tính
                <small>Chọn ảnh có sẵn trên thiết bị này</small>
              </span>
            </button>
            <button
              className="secondary"
              onClick={() => {
                const id = uploadMenu;
                setUploadMenu(undefined);
                void openTransfer(id);
              }}
            >
              <Smartphone size={22} />
              <span>
                Tải lên từ điện thoại
                <small>Quét mã QR để chụp hoặc gửi ảnh</small>
              </span>
            </button>
          </div>
        </Modal>
      )}
      {cropStudent?.image && (
        <CropEditor
          image={cropStudent.image}
          initial={cropStudent.crop}
          close={() => setCropId(undefined)}
          save={(crop) => {
            change(cropStudent.id, { crop });
            setCropId(undefined);
            setToast("Đã cập nhật vùng cắt ảnh.");
          }}
        />
      )}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={20} />
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="Đóng thông báo"
            onClick={() => setToast("")}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
