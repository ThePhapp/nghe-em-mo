import { useCallback, useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  ImagePlus,
  Camera as CameraIcon,
  Upload,
  WandSparkles,
  Download,
  Images,
  ShieldCheck,
  ChevronRight,
  Search,
  Check,
  X,
  Trash2,
  Crop,
  RotateCcw,
  GraduationCap,
  HelpCircle,
  ArrowUpRight,
  LoaderCircle,
  Lightbulb,
  SlidersHorizontal,
  UserRound,
  LayoutGrid,
  Info,
  Heart,
  CheckCircle2,
  Menu,
} from "lucide-react";
import type { Student } from "./types";
import { newStudent, originalCrop } from "./types";
import { careers, normalize, safeFilename } from "./careers";
import { readPhoto, download } from "./image";
import { generateCareerImage } from "./providers";
import { CropEditor } from "./components/CropEditor";
import { Camera } from "./components/Camera";
import { Modal } from "./components/Modal";
import JSZip from "jszip";

const statusText = {
  empty: "Chưa có ảnh",
  ready: "Sẵn sàng",
  generating: "Đang tạo",
  done: "Hoàn thành",
  error: "Cần kiểm tra",
};
const ages = [
  "Giữ độ tuổi hiện tại",
  "Phiên bản trưởng thành",
  "Tự động phù hợp",
] as const;
const styles = ["Ảnh chân thực", "Minh họa", "Hoạt hình"] as const;

export default function App() {
  const [students, setStudents] = useState<Student[]>(() => [newStudent()]);
  const [activeId, setActiveId] = useState("");
  const [query, setQuery] = useState("");
  const [camera, setCamera] = useState<string>();
  const [cropId, setCropId] = useState<string>();
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState<"preview" | "gallery">("preview");
  const [progress, setProgress] = useState<{
    current: number;
    total: number;
  }>();
  const [zipBusy, setZipBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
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
    setQuery("");
    setTab("preview");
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
            ? `Đã tạo ${count}/${queue.length} thẻ ảnh demo. Bạn có thể tải ảnh ngay!`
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
          `${safeFilename(s.studentName, s.career)}-${i + 1}.png`,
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
  const filtered = careers.filter((c) =>
    normalize(c.name).includes(normalize(query)),
  );
  const cropStudent = students.find((s) => s.id === cropId);
  function focusStudent(id: string) {
    setActiveId(id);
    setQuery("");
    setTab("preview");
  }
  const step = (number: string, title: string, subtitle: string) => (
    <div className="step-heading">
      <span className="step-number">{number}</span>
      <div>
        <h3>{title}</h3>
        <p>{subtitle}</p>
      </div>
    </div>
  );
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
      <aside className={`sidebar ${mobileNav ? "nav-open" : ""}`}>
        <a className="brand" href="#" aria-label="Hóa thân Nghề nghiệp">
          <span className="brand-mark">
            <Sparkles size={25} />
          </span>
          <span>
            Hóa thân<span className="brand-sub">NGHỀ NGHIỆP</span>
          </span>
        </a>
        <div className="workspace-label">KHÔNG GIAN SÁNG TẠO</div>
        <nav>
          <button
            className={tab === "preview" ? "nav-item active" : "nav-item"}
            onClick={() => {
              setTab("preview");
              setMobileNav(false);
            }}
          >
            <WandSparkles size={20} /> Tạo ảnh nghề nghiệp{" "}
            <ChevronRight size={16} />
          </button>
          <button
            className={tab === "gallery" ? "nav-item active" : "nav-item"}
            onClick={() => {
              setTab("gallery");
              setMobileNav(false);
            }}
          >
            <Images size={20} /> Bộ sưu tập{" "}
            <span className="nav-count">{done.length}</span>
          </button>
        </nav>
        <div className="sidebar-note">
          <div className="note-star">✦</div>
          <h3>
            Mỗi ước mơ đều
            <br />
            xứng đáng tỏa sáng.
          </h3>
          <p>
            Cùng các em khám phá
            <br />
            những khả năng tuyệt vời!
          </p>
          <div className="note-doodle">
            ✧ <span>↗</span> ✦
          </div>
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setHelp(true)}>
            <HelpCircle size={20} /> Hướng dẫn sử dụng
          </button>
          <div className="teacher-avatar">
            <span>GV</span>
            <div>
              <strong>Không gian giáo viên</strong>
              <small>Cùng em nuôi dưỡng ước mơ</small>
            </div>
            <GraduationCap size={18} />
          </div>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Mở menu"
              onClick={() => setMobileNav(!mobileNav)}
            >
              <Menu />
            </button>
            <span>Không gian sáng tạo</span>
            <ChevronRight size={15} />
            <strong>
              {tab === "preview" ? "Tạo ảnh nghề nghiệp" : "Bộ sưu tập"}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="demo-badge">
              <span /> CHẾ ĐỘ DEMO
            </span>
            <button
              className="icon-button"
              aria-label="Hướng dẫn sử dụng"
              onClick={() => setHelp(true)}
            >
              <HelpCircle size={21} />
            </button>
          </div>
        </header>
        <main>
          <section className="hero">
            <div className="hero-content">
              <span className="eyebrow">
                <span /> CHẮP CÁNH ƯỚC MƠ
              </span>
              <h1>
                Hôm nay em mơ,
                <br />
                ngày mai em{" "}
                <span>
                  tỏa sáng
                  <svg viewBox="0 0 250 15" aria-hidden="true">
                    <path d="M3 11 Q120 -2 247 7" />
                  </svg>
                </span>
                <span className="hero-sparkle">✦</span>
              </h1>
              <p>
                Biến những ước mơ nghề nghiệp thành thẻ ảnh đầy cảm hứng.
                <br />
                Một hoạt động nhỏ, mở ra cả bầu trời tương lai.
              </p>
              <div className="hero-tags">
                <span>
                  <ShieldCheck size={16} /> Ảnh chỉ xử lý trên thiết bị
                </span>
                <span>
                  <Heart size={15} /> Dành cho lớp học
                </span>
              </div>
            </div>
            <div className="dream-art" aria-hidden="true">
              <span className="art-orbit" />
              <span className="art-spark s1">✦</span>
              <span className="art-spark s2">✧</span>
              <div className="dream-card card-back">
                <span>🚀</span>
                <i>Nhà thám hiểm tương lai</i>
              </div>
              <div className="dream-card card-front">
                <div className="illustration-scene">
                  <span className="scene-dot d1" />
                  <span className="scene-dot d2" />
                  <svg viewBox="0 0 200 170">
                    <path d="M30 165q0-55 70-55t70 55" fill="#fff" />
                    <path d="m77 112 23 51 24-51" fill="#cfe8f5" />
                    <path
                      d="m75 110-12 17 23 3-8 15 22 22-9-54M125 110l12 17-23 3 8 15-22 22 9-54"
                      fill="#e8f4ff"
                    />
                    <rect
                      x="85"
                      y="86"
                      width="30"
                      height="32"
                      rx="10"
                      fill="#e8ac7a"
                    />
                    <ellipse cx="100" cy="65" rx="40" ry="44" fill="#f5c79d" />
                    <path
                      d="M60 64Q46 14 95 15q57-7 49 52l-14-24q-23 10-43-9L65 67"
                      fill="#36314b"
                    />
                    <path d="M68 32q-9-22 9-24 10 0 12 9" fill="#36314b" />
                    <circle cx="85" cy="66" r="3" fill="#36314b" />
                    <circle cx="114" cy="66" r="3" fill="#36314b" />
                    <path
                      d="M90 83q10 9 20-1"
                      stroke="#a65340"
                      strokeWidth="3"
                      fill="none"
                      strokeLinecap="round"
                    />
                    <path
                      d="M77 119q-17 21 2 32m45-32q18 27-4 31"
                      fill="none"
                      stroke="#425b87"
                      strokeWidth="4"
                    />
                    <circle cx="119" cy="149" r="6" fill="#425b87" />
                    <path
                      d="M140 128v18m-9-9h18"
                      stroke="#3d8cba"
                      strokeWidth="4"
                    />
                  </svg>
                  <span className="medical-plus">+</span>
                </div>
                <div className="dream-card-label">
                  <span className="little-icon">🩺</span>
                  <div>
                    <small>ƯỚC MƠ CỦA EM</small>
                    <strong>Bác sĩ tương lai</strong>
                  </div>
                  <span className="little-star">✦</span>
                </div>
              </div>
              <span className="art-label">
                <Sparkles size={14} /> Tương lai bắt đầu từ ước mơ
              </span>
            </div>
          </section>
          <div className="notice">
            <Info size={17} />
            <p>
              <strong>Bạn đang dùng chế độ demo.</strong> Ứng dụng tạo thẻ từ
              ảnh gốc, chưa thay đổi khuôn mặt hay trang phục bằng AI.
            </p>
            <span>
              100% riêng tư <ShieldCheck size={15} />
            </span>
          </div>
          <div className="section-toolbar">
            <div>
              <h2>
                {tab === "preview"
                  ? "Cùng em khám phá tương lai"
                  : "Bộ sưu tập ước mơ"}{" "}
                <span className="count-pill">{students.length} học sinh</span>
              </h2>
              <p>
                {tab === "preview"
                  ? "Thêm ảnh, chọn nghề và để những ước mơ lên hình."
                  : "Những thẻ ảnh đã tạo trong phiên làm việc này."}
              </p>
            </div>
            <button className="secondary" disabled={busy} onClick={add}>
              <Plus size={18} /> Thêm học sinh
            </button>
          </div>
          {tab === "gallery" ? (
            <section className="gallery">
              {done.length ? (
                done.map((s) => (
                  <article className="gallery-card" key={s.id}>
                    <img
                      src={s.result}
                      alt={`Thẻ demo ${s.studentName || "học sinh"} – ${s.career}`}
                    />
                    <h3>
                      {s.studentName || "Học sinh"} · {s.career}
                    </h3>
                    <p className="demo-caption">Ảnh demo – chưa kết nối AI</p>
                    <div className="button-row">
                      <button
                        className="secondary"
                        onClick={() =>
                          download(
                            s.blob!,
                            `${safeFilename(s.studentName, s.career)}.png`,
                          )
                        }
                      >
                        <Download size={17} /> Tải PNG
                      </button>
                      <button
                        className="text-button"
                        onClick={() => focusStudent(s.id)}
                      >
                        Chỉnh sửa <ArrowUpRight size={16} />
                      </button>
                    </div>
                  </article>
                ))
              ) : (
                <div className="gallery-empty">
                  <Images size={45} />
                  <h3>Bộ sưu tập đang chờ ước mơ đầu tiên</h3>
                  <p>
                    Tạo một thẻ ảnh để lưu lại khoảnh khắc khám phá nghề nghiệp
                    của các em.
                  </p>
                  <button className="primary" onClick={() => setTab("preview")}>
                    Bắt đầu tạo ảnh <ChevronRight size={17} />
                  </button>
                </div>
              )}
            </section>
          ) : (
            <>
              <div className="student-tabs" aria-label="Danh sách học sinh">
                {students.map((s, i) => (
                  <div
                    key={s.id}
                    className={`student-tab ${s.id === selected?.id ? "selected" : ""}`}
                  >
                    <button onClick={() => focusStudent(s.id)}>
                      <span className={`student-dot ${s.status}`}>
                        {s.status === "done" ? <Check size={13} /> : i + 1}
                      </span>
                      <span>{s.studentName || `Học sinh ${i + 1}`}</span>
                      {s.status === "error" && <span className="error-dot" />}
                    </button>
                    <button
                      disabled={busy}
                      className="tab-delete"
                      aria-label={`Xóa ${s.studentName || `học sinh ${i + 1}`}`}
                      onClick={() => remove(s.id)}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
                <button
                  className="add-tab"
                  disabled={busy}
                  onClick={add}
                  aria-label="Thêm học sinh"
                >
                  <Plus size={19} />
                </button>
              </div>
              {selected ? (
                <div className="editor-layout">
                  <section className="settings-panel">
                    <div className="panel-heading">
                      <div>
                        <UserRound size={18} />
                        <h2>
                          {selected.studentName ||
                            `Học sinh ${selectedIndex + 1}`}
                        </h2>
                      </div>
                      <span className={`status ${selected.status}`}>
                        {selected.status === "generating" && (
                          <LoaderCircle size={12} className="spin" />
                        )}
                        {statusText[selected.status]}
                      </span>
                    </div>
                    <fieldset disabled={busy} className="settings-fields">
                      <section className="step-section">
                        {step(
                          "01",
                          "Thêm học sinh",
                          "Một bức ảnh nhỏ, khởi đầu một ước mơ.",
                        )}
                        <div className="source-buttons">
                          <button
                            className="source-button selected-source"
                            onClick={() => chooseUpload(selected.id)}
                          >
                            <Upload size={17} /> Tải ảnh lên
                          </button>
                          <button
                            className="source-button"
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
                              <small>Ảnh chỉ có trong phiên làm việc này</small>
                              <div className="photo-actions">
                                <button onClick={() => setCropId(selected.id)}>
                                  <Crop size={14} /> Cắt / chỉnh ảnh
                                </button>
                                <button
                                  onClick={() => chooseUpload(selected.id)}
                                >
                                  Đổi ảnh
                                </button>
                                <button
                                  aria-label="Xóa ảnh"
                                  onClick={() => {
                                    release(selected.image);
                                    change(selected.id, {
                                      image: undefined,
                                      crop: { ...originalCrop },
                                    });
                                  }}
                                >
                                  <Trash2 size={15} />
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
                              <ImagePlus size={25} />
                            </span>
                            <strong>
                              Kéo thả ảnh vào đây hoặc <span>chọn ảnh</span>
                            </strong>
                            <small>JPG, PNG, WebP · Tối đa 10 MB/ảnh</small>
                            <span className="multi-hint">
                              Có thể chọn nhiều ảnh để thêm nhiều học sinh
                            </span>
                          </button>
                        )}
                        <label className="field">
                          Tên học sinh{" "}
                          <span className="optional">(không bắt buộc)</span>
                          <input
                            maxLength={70}
                            placeholder="Ví dụ: Nguyễn Minh Anh"
                            value={selected.studentName}
                            onChange={(e) =>
                              change(selected.id, {
                                studentName: e.target.value,
                              })
                            }
                          />
                        </label>
                      </section>
                      <section className="step-section">
                        {step(
                          "02",
                          "Chọn nghề nghiệp",
                          "Lớn lên, em muốn trở thành ai?",
                        )}
                        <div className="search-field">
                          <Search size={17} />
                          <input
                            aria-label="Tìm nghề nghiệp"
                            placeholder="Tìm nghề nghiệp em yêu thích…"
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                          />
                          {query && (
                            <button
                              aria-label="Xóa tìm kiếm"
                              className="icon-button"
                              onClick={() => setQuery("")}
                            >
                              <X size={15} />
                            </button>
                          )}
                        </div>
                        <div className="career-grid">
                          {filtered.map((c) => (
                            <button
                              key={c.name}
                              className={`career-option ${selected.career === c.name ? "chosen" : ""}`}
                              onClick={() =>
                                change(selected.id, { career: c.name })
                              }
                            >
                              <span>{c.icon}</span>
                              {c.name}
                              {selected.career === c.name && (
                                <i>
                                  <Check size={11} />
                                </i>
                              )}
                            </button>
                          ))}
                        </div>
                        {!filtered.length && (
                          <p className="muted">
                            Chưa tìm thấy nghề. Bạn có thể nhập nghề riêng bên
                            dưới.
                          </p>
                        )}
                        <label className="field custom-career">
                          Hoặc nhập nghề em mơ ước
                          <input
                            maxLength={80}
                            placeholder="Ví dụ: Nhà bảo tồn động vật"
                            value={selected.career}
                            onChange={(e) =>
                              change(selected.id, { career: e.target.value })
                            }
                          />
                        </label>
                        {selected.career && (
                          <div className="career-description">
                            <Lightbulb size={17} />
                            <p>
                              {career?.description ||
                                `Bối cảnh và trang phục gợi ý theo nghề ${selected.career}.`}
                              <small>
                                Trong demo, ảnh gốc được giữ nguyên trên nền thẻ
                                trang trí.
                              </small>
                            </p>
                          </div>
                        )}
                      </section>
                      <section className="step-section">
                        {step(
                          "03",
                          "Độ tuổi hiển thị",
                          "Hình dung em trong hành trình tương lai.",
                        )}
                        <div className="age-options">
                          {ages.map((age, i) => (
                            <label
                              key={age}
                              className={`age-option ${selected.age === age ? "checked" : ""}`}
                            >
                              <input
                                type="radio"
                                name={`age-${selected.id}`}
                                checked={selected.age === age}
                                onChange={() => change(selected.id, { age })}
                              />
                              <span>{age}</span>
                              {i === 2 && <small>Đề xuất</small>}
                            </label>
                          ))}
                        </div>
                        <p className="field-hint">
                          Lựa chọn được ghi trên thẻ demo; chưa thay đổi độ tuổi
                          trong ảnh.
                        </p>
                      </section>
                      <section className="step-section last-step">
                        {step(
                          "04",
                          "Tùy chỉnh ảnh",
                          "Thêm một chút sắc màu của riêng em.",
                        )}
                        <label className="field">Phong cách</label>
                        <div className="segmented">
                          {styles.map((style, i) => (
                            <button
                              className={
                                selected.style === style ? "selected" : ""
                              }
                              key={style}
                              onClick={() => change(selected.id, { style })}
                            >
                              {["📷", "🖌️", "🧸"][i]} {style}
                            </button>
                          ))}
                        </div>
                        <label className="field">Tỉ lệ khung ảnh</label>
                        <div className="ratio-options">
                          {(["1:1", "4:5", "9:16"] as const).map((r) => (
                            <button
                              key={r}
                              className={selected.ratio === r ? "selected" : ""}
                              onClick={() => change(selected.id, { ratio: r })}
                            >
                              <span
                                style={{
                                  aspectRatio: r.replace(":", "/"),
                                  height: 21,
                                }}
                              />
                              {r}
                              <small>
                                {r === "1:1"
                                  ? "Vuông"
                                  : r === "4:5"
                                    ? "Chân dung"
                                    : "Toàn màn hình"}
                              </small>
                            </button>
                          ))}
                        </div>
                        <label className="field">
                          Bối cảnh
                          <select
                            aria-label="Bối cảnh"
                            value={
                              selected.background === "" ? "auto" : "custom"
                            }
                            onChange={(e) =>
                              change(selected.id, {
                                background:
                                  e.target.value === "auto"
                                    ? ""
                                    : career?.description || "Bối cảnh của em",
                              })
                            }
                          >
                            <option value="auto">Tự động theo nghề</option>
                            <option value="custom">Nhập bối cảnh riêng</option>
                          </select>
                        </label>
                        {selected.background !== "" && (
                          <label className="field">
                            Bối cảnh riêng
                            <input
                              maxLength={160}
                              value={selected.background}
                              onChange={(e) =>
                                change(selected.id, {
                                  background: e.target.value || " ",
                                })
                              }
                            />
                          </label>
                        )}
                        <label className="field">
                          Hướng dẫn bổ sung{" "}
                          <span className="optional">(không bắt buộc)</span>
                          <textarea
                            rows={2}
                            maxLength={250}
                            placeholder="Ví dụ: nền bệnh viện sáng, tư thế đứng…"
                            value={selected.instructions}
                            onChange={(e) =>
                              change(selected.id, {
                                instructions: e.target.value,
                              })
                            }
                          />
                        </label>
                      </section>
                    </fieldset>
                    <div className="generate-area">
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
                        <span>DEMO</span>
                      </button>
                      <p>
                        <ShieldCheck size={13} /> An toàn, riêng tư và không cần
                        API key
                      </p>
                    </div>
                  </section>
                  <aside className="preview-column">
                    <section className="preview-panel">
                      <div className="panel-heading">
                        <div>
                          <Images size={18} />
                          <h2>Không gian ước mơ</h2>
                        </div>
                        <span className="preview-tag">XEM TRƯỚC</span>
                      </div>
                      <div className="preview-body">
                        {selected.result ? (
                          <>
                            <div className="result-header">
                              <span>
                                <CheckCircle2 size={17} /> Thẻ ảnh đã sẵn sàng!
                              </span>
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() => void run(false)}
                              >
                                <RotateCcw size={14} /> Tạo lại
                              </button>
                            </div>
                            <div className="comparison">
                              <figure>
                                <div className="original-frame">
                                  <img
                                    src={selected.image}
                                    alt="Ảnh gốc để so sánh"
                                  />
                                </div>
                                <figcaption>Ảnh gốc</figcaption>
                              </figure>
                              <figure className="result-figure">
                                <img
                                  className="result-image"
                                  src={selected.result}
                                  alt={`Thẻ minh họa demo nghề ${selected.career}`}
                                />
                                <figcaption>Thẻ ảnh ước mơ</figcaption>
                              </figure>
                            </div>
                            <p className="demo-caption">
                              Ảnh demo – chưa kết nối AI
                            </p>
                            <button
                              className="primary full-width"
                              onClick={() =>
                                download(
                                  selected.blob!,
                                  `${safeFilename(selected.studentName, selected.career)}.png`,
                                )
                              }
                            >
                              <Download size={18} /> Tải ảnh PNG
                            </button>
                          </>
                        ) : (
                          <div
                            className={`empty-preview ${selected.status === "generating" ? "creating" : ""}`}
                          >
                            <span className="preview-corner top-left" />
                            <span className="preview-corner bottom-right" />
                            <div className="empty-art">
                              <div className="empty-card back" />
                              <div className="empty-card front">
                                <ImagePlus size={43} strokeWidth={1.4} />
                                <span>✦</span>
                              </div>
                              <span className="empty-star">✧</span>
                            </div>
                            <h3>
                              {selected.status === "generating"
                                ? "Đang chắp cánh ước mơ…"
                                : "Một ước mơ sắp thành hình"}
                            </h3>
                            <p>
                              {selected.status === "generating" ? (
                                "Đang tạo thẻ minh họa từ ảnh gốc trên thiết bị."
                              ) : (
                                <>
                                  Thêm ảnh và chọn một nghề em yêu thích.
                                  <br />
                                  Thẻ ảnh của em sẽ xuất hiện tại đây.
                                </>
                              )}
                            </p>
                            {selected.status === "generating" ? (
                              <LoaderCircle className="spin" size={25} />
                            ) : (
                              <span className="empty-label">
                                <Sparkles size={14} /> Sẵn sàng cho điều kỳ diệu
                                nhỏ
                              </span>
                            )}
                          </div>
                        )}
                        <div className="preview-settings">
                          <span>
                            <SlidersHorizontal size={14} />
                            {selected.style}
                          </span>
                          <span>{selected.ratio}</span>
                          <span>{selected.age}</span>
                        </div>
                      </div>
                    </section>
                    <section className="tip-card">
                      <span className="tip-icon">
                        <Lightbulb size={22} />
                      </span>
                      <div>
                        <h3>Một chút gợi ý cho thầy cô</h3>
                        <p>
                          Ảnh rõ mặt, đủ sáng sẽ giúp thẻ ảnh đẹp hơn. Hãy để
                          các em tự chọn nghề và kể về ước mơ của mình nhé!
                        </p>
                      </div>
                    </section>
                    <section className="privacy-card">
                      <ShieldCheck size={22} />
                      <div>
                        <h3>Ước mơ được nâng niu, ảnh được bảo vệ</h3>
                        <p>
                          Ảnh chỉ được xử lý trong phiên trình duyệt, không gửi
                          lên máy chủ hay bên thứ ba. Tải lại trang sẽ xóa toàn
                          bộ ảnh.
                        </p>
                        <p className="consent">
                          Chỉ sử dụng ảnh học sinh khi đã được phụ huynh/người
                          giám hộ đồng ý.
                        </p>
                      </div>
                    </section>
                  </aside>
                </div>
              ) : (
                <div className="gallery-empty">
                  <UserRound size={42} />
                  <h3>Bắt đầu với một nhà khám phá nhỏ</h3>
                  <p>Thêm học sinh để cùng em khám phá nghề nghiệp mơ ước.</p>
                  <button className="primary" onClick={add}>
                    <Plus size={18} /> Thêm học sinh
                  </button>
                </div>
              )}
            </>
          )}
          <div className="batch-bar">
            <div className="batch-summary">
              <span className="batch-icon">
                <LayoutGrid size={20} />
              </span>
              <div>
                <strong>
                  {progress
                    ? `Đang tạo ${progress.current}/${progress.total} học sinh`
                    : `${done.length}/${students.length} thẻ ảnh đã hoàn thành`}
                </strong>
                <small>
                  {progress
                    ? "Đang lần lượt tạo ảnh cho từng em…"
                    : "Mỗi em một ước mơ, cả lớp một hành trình."}
                </small>
              </div>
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
                )}{" "}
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
                )}{" "}
                Tạo tất cả{" "}
                <span className="button-count">{students.length}</span>
              </button>
            </div>
            {progress && (
              <div
                className="batch-progress"
                style={{
                  width: `${(progress.current / progress.total) * 100}%`,
                }}
              />
            )}
          </div>
          <p className="session-consent">
            <ShieldCheck size={14} /> Chỉ sử dụng ảnh học sinh khi đã được phụ
            huynh/người giám hộ đồng ý.
          </p>
          <footer>
            <span>
              <GraduationCap size={16} /> Hóa thân Nghề nghiệp{" "}
              <span className="footer-dot">•</span> Nuôi dưỡng ước mơ, mở lối
              tương lai
            </span>
            <span>
              Được tạo nên cho những điều lớn lao <Heart size={13} />
            </span>
          </footer>
        </main>
      </div>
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
      )}{" "}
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
      )}{" "}
      {help && (
        <Modal title="Cùng em tạo thẻ ảnh ước mơ" close={() => setHelp(false)}>
          <ol className="help-steps">
            <li>
              Thêm học sinh, tải ảnh hoặc chụp bằng camera. Chọn nhiều ảnh để
              thêm nhiều em cùng lúc.
            </li>
            <li>
              Chọn tên nghề hoặc nhập nghề riêng. Điều chỉnh độ tuổi, phong
              cách, khung hình và bối cảnh cho từng em.
            </li>
            <li>
              Bấm “Tạo ảnh” cho từng em hoặc “Tạo tất cả” để xử lý lần lượt cả
              lớp.
            </li>
            <li>
              So sánh ảnh gốc với thẻ demo, tải ảnh PNG hoặc tải tất cả dạng ZIP
              trước khi đóng trang.
            </li>
          </ol>
          <div className="career-description">
            <Info size={20} />
            <p>
              Chế độ demo chỉ ghép ảnh gốc vào thẻ trang trí bằng Canvas. Không
              thay trang phục, khuôn mặt hay tuổi bằng AI. Ảnh không được lưu
              lâu dài và không rời thiết bị.
            </p>
          </div>
          <p className="muted">
            Camera trên điện thoại cần HTTPS. Khi không có camera hoặc không cấp
            quyền, hãy dùng “Tải ảnh lên”.
          </p>
          <button className="primary full-width" onClick={() => setHelp(false)}>
            Mình đã hiểu <Check size={18} />
          </button>
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={20} />
          <span>{toast}</span>
          <button aria-label="Đóng thông báo" onClick={() => setToast("")}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
