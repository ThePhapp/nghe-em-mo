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
} from "lucide-react";
import type { Student } from "./types";
import { newStudent, originalCrop } from "./types";
import { careers, safeFilename } from "./careers";
import { readPhoto, download } from "./image";
import { generateCareerImage } from "./providers";
import { CropEditor } from "./components/CropEditor";
import { Camera } from "./components/Camera";
import JSZip from "jszip";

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
  const busy = !!progress;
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
  async function receive(files: FileList | File[], id: string) {
    const items = Array.from(files);
    if (!items.length || generationLock.current) return;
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
          return;
        }
        hold(url);
        const old = current.current.find((s) => s.id === studentId);
        release(old?.image);
        change(studentId, { image: url, crop: { ...originalCrop } });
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
      },
      false,
    );
    try {
      const result = await generateCareerImage({
        ...student,
        image: student.image,
        career: student.career.trim(),
      });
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
        { status: "done", result: url, blob: result.blob },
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
      for (let i = 0; i < queue.length; i++) {
        if (!mounted.current) break;
        setProgress({ current: i + 1, total: queue.length });
        if (queue[i].image && queue[i].career.trim()) {
          release(queue[i].result);
          change(
            queue[i].id,
            {
              status: "generating",
              result: undefined,
              blob: undefined,
              error: undefined,
            },
            false,
          );
        }
        await new Promise((resolve) => setTimeout(resolve, 180));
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
        <div>
          <h1>Hóa thân Nghề nghiệp</h1>
          <p>Thêm ảnh, chọn nghề và cùng em khám phá ước mơ.</p>
        </div>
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
                    onClick={() => chooseUpload(selected.id)}
                  >
                    <Upload size={18} /> Tải ảnh lên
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
            </section>
            <section className="preview-panel">
              <div className="section-heading">
                <h2>Kết quả</h2>
                <span className="subtle-label">
                  Học sinh {selectedIndex + 1}
                </span>
              </div>
              {selected.result ? (
                <>
                  <p className="result-header">
                    <CheckCircle2 size={18} />
                    Thẻ ảnh đã sẵn sàng!
                  </p>
                  <div className="comparison">
                    <figure>
                      <div className="original-frame">
                        <img src={selected.image} alt="Ảnh gốc để so sánh" />
                      </div>
                      <figcaption>Ảnh gốc</figcaption>
                    </figure>
                    <figure className="result-figure">
                      <img
                        className="result-image"
                        src={selected.result}
                        alt={`Thẻ minh họa nghề ${selected.career}`}
                      />
                      <figcaption>{selected.career}</figcaption>
                    </figure>
                  </div>
                  <button
                    className="primary full-width"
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
                </>
              ) : (
                <div className="empty-preview">
                  {selected.status === "generating" ? (
                    <LoaderCircle size={44} className="spin" />
                  ) : (
                    <ImagePlus size={52} strokeWidth={1.3} />
                  )}
                  <h3>
                    {selected.status === "generating"
                      ? "Đang tạo thẻ ảnh…"
                      : "Ước mơ của em sẽ xuất hiện ở đây"}
                  </h3>
                  <p>Thêm ảnh và chọn nghề để bắt đầu.</p>
                </div>
              )}
              <p className="image-note">
                Thẻ minh họa từ ảnh gốc · Giữ nguyên khuôn mặt và trang phục.
              </p>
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
              <progress value={progress.current} max={progress.total} />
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
            Ảnh chỉ được xử lý trong phiên trình duyệt, không tải lên máy chủ.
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
