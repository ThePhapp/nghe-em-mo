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
  Volume2,
  VolumeX,
  ChevronDown,
} from "lucide-react";
import type { Student } from "./types";
import { newStudent, originalCrop } from "./types";
import { safeFilename } from "./careers";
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
import { CareerPicker } from "./components/CareerPicker";
import { EmptyPreview } from "./components/EmptyPreview";
import { useWaitingMusic } from "./services/waiting-music";
import { CreditBalance } from "./components/CreditBalance";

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
  const [transfers, setTransfers] = useState<PhotoTransfer[]>([]);
  const [visibleTransfer, setVisibleTransfer] = useState<string>();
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
  const music = useWaitingMusic();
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
    transfers
      .filter((transfer) => transfer.studentId === id)
      .forEach((transfer) => closeTransfer(transfer.id));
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
      if (mounted.current) {
        setTransfers((transfers) => [...transfers, { ...data, studentId }]);
        setVisibleTransfer(data.id);
      }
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
  function closeTransfer(id: string) {
    void teacherFetch(`/api/photo-transfers/${id}/close`, {
      method: "POST",
      keepalive: true,
    }).catch(() => {});
    setTransfers((transfers) =>
      transfers.filter((transfer) => transfer.id !== id),
    );
    setVisibleTransfer((visible) => (visible === id ? undefined : visible));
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
      music.start();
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
      music.stop();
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
    } finally {
      music.stop();
    }
  }
  async function run(all: boolean) {
    if (generationLock.current) return;
    generationLock.current = true;
    music.prepare();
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
      music.stop();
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
          <img
            src="/classroom-logo.svg"
            alt="Lớp học vui nhộn"
            width={48}
            height={48}
          />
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
                  {!(selected.status === "empty" && selected.image) && (
                    <span className={`status ${selected.status}`}>
                      {statusText[selected.status]}
                    </span>
                  )}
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
                  </button>
                )}
                <div className="section-heading career-heading">
                  <h2>
                    <span className="step-number">2</span> Chọn nghề nghiệp
                  </h2>
                </div>
                <CareerPicker
                  key={selected.id}
                  value={selected.career}
                  custom={selected.customCareer}
                  change={(career, customCareer) =>
                    change(selected.id, { career, customCareer })
                  }
                />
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
              <div className="generation-mode-row">
                <label
                  className="generation-mode-picker"
                  title="Chế độ cho lần tạo ảnh tiếp theo"
                >
                  <Sparkles size={14} />
                  <select
                    aria-label="Chế độ tạo ảnh"
                    disabled={busy}
                    value={selected.mode || "standard"}
                    onChange={(event) =>
                      change(
                        selected.id,
                        { mode: event.target.value as "standard" | "fast" },
                        false,
                      )
                    }
                  >
                    <option value="standard">Standard Mode</option>
                    <option value="fast">Fast Mode</option>
                  </select>
                  <ChevronDown size={13} />
                </label>
                <span>
                  {selected.mode === "fast"
                    ? "Qwen Image Edit 2511"
                    : "FLUX.2 Pro Edit"}
                </span>
              </div>
              {music.active && (
                <button className="text-button" onClick={music.toggle}>
                  {music.playing ? (
                    <Volume2 size={18} />
                  ) : (
                    <VolumeX size={18} />
                  )}
                  {music.playing ? "Tắt nhạc chờ" : "Phát nhạc chờ"}
                </button>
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
                <EmptyPreview generating={selected.status === "generating"} />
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
      {transfers.map((transfer) => (
        <PhoneReceiver
          key={transfer.id}
          transfer={transfer}
          visible={visibleTransfer === transfer.id}
          hide={() => setVisibleTransfer(undefined)}
          close={() => closeTransfer(transfer.id)}
          receive={async (file) => {
            if (
              !current.current.some(
                (student) => student.id === transfer.studentId,
              )
            ) {
              closeTransfer(transfer.id);
              return false;
            }
            const received = await receive([file], transfer.studentId);
            if (received) {
              if (visibleTransfer === transfer.id)
                setActiveId(transfer.studentId);
              closeTransfer(transfer.id);
              setToast(
                "Đã nhận ảnh từ điện thoại. Chọn nghề rồi bấm tạo ảnh để khám phá ước mơ.",
              );
            }
            return received;
          }}
        />
      ))}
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
      <CreditBalance ensureAccess={ensureAccess} />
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
