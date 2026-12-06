import { useState } from "react";
import type { CSSProperties } from "react";
import {
  BookOpen,
  Check,
  ChefHat,
  ChevronRight,
  Code2,
  Plane,
  Rocket,
  Search,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { careers, categories, normalize } from "../careers";
import { Modal } from "./Modal";

const themes: Record<string, { color: string; text: string }> = {
  "Y tế": {
    color: "#b8eddc",
    text: "Chăm sóc sức khỏe, mang nụ cười đến mọi người.",
  },
  "Giáo dục": {
    color: "#ffe2a0",
    text: "Chia sẻ kiến thức, thắp sáng những ước mơ.",
  },
  "An toàn": {
    color: "#b7d9ff",
    text: "Dũng cảm bảo vệ và giúp đỡ mọi người.",
  },
  "Công nghệ": {
    color: "#cfc4ff",
    text: "Sáng tạo những điều mới, xây dựng tương lai.",
  },
  "Khám phá": {
    color: "#b5e5ff",
    text: "Bay thật xa, khám phá thế giới rộng lớn.",
  },
  "Dịch vụ": {
    color: "#ffd1b6",
    text: "Làm mỗi ngày thêm vui bằng tài năng của em.",
  },
  "Sáng tạo": {
    color: "#f5c6e6",
    text: "Biến trí tưởng tượng thành những điều tuyệt vời.",
  },
  "Thể thao": {
    color: "#ffe697",
    text: "Rèn luyện mỗi ngày, chinh phục những thử thách.",
  },
  "Thiên nhiên": {
    color: "#c8ecad",
    text: "Yêu thiên nhiên, cùng chăm sóc hành tinh xanh.",
  },
};
const featured = [
  { id: "doctor", Icon: Stethoscope },
  { id: "teacher", Icon: BookOpen },
  { id: "pilot", Icon: Plane },
  { id: "programmer", Icon: Code2 },
  { id: "chef", Icon: ChefHat },
  { id: "astronaut", Icon: Rocket },
].map(({ id, Icon }) => ({
  ...careers.find((career) => career.id === id)!,
  Icon,
}));

export function CareerPicker({
  value,
  custom,
  change,
}: {
  value: string;
  custom?: boolean;
  change: (career: string, custom: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("Tất cả");
  const selected = careers.find((career) => career.name === value);
  const visible = careers.filter(
    (career) =>
      (category === "Tất cả" || career.category === category) &&
      normalize(career.name + " " + career.category).includes(
        normalize(search.trim()),
      ),
  );
  const theme = themes[selected?.category || "Sáng tạo"];
  function explore() {
    setSearch("");
    setCategory("Tất cả");
    setOpen(true);
  }
  function choose(name: string, other = false) {
    change(name, other);
    setOpen(false);
  }
  return (
    <div className="career-picker">
      <button
        type="button"
        className="career-choice"
        data-career={value}
        aria-label={`Chọn nghề nghiệp: ${value || (custom ? "Nghề khác của em" : "Em muốn trở thành ai?")}`}
        style={{ "--career-color": theme.color } as CSSProperties}
        onClick={explore}
      >
        <span className="career-choice-icon" aria-hidden="true">
          {selected?.icon || (custom ? "🌈" : "🚀")}
        </span>
        <span className="career-choice-copy">
          <small>{value ? "Ước mơ của em" : "Hành trình ước mơ"}</small>
          <strong>
            {value || (custom ? "Nghề khác của em" : "Em muốn trở thành ai?")}
          </strong>
          <span>
            {value
              ? selected
                ? theme.text
                : "Mỗi ước mơ đều có một hành trình riêng!"
              : "Chạm để khám phá những nghề thật thú vị!"}
          </span>
        </span>
        <ChevronRight size={19} />
      </button>
      {!value && !custom && (
        <>
          <p className="career-invitation">Chọn nhanh</p>
          <div className="career-quick-picks" aria-label="Gợi ý nghề nghiệp">
            {featured.map((career) => (
              <button
                type="button"
                key={career.id}
                onClick={() => choose(career.name)}
                style={
                  {
                    "--career-color": themes[career.category].color,
                  } as CSSProperties
                }
              >
                <span aria-hidden="true">
                  <career.Icon size={20} strokeWidth={1.7} />
                </span>
                <strong>{career.name}</strong>
              </button>
            ))}
          </div>
        </>
      )}
      <button type="button" className="career-explore" onClick={explore}>
        <Sparkles size={16} />
        {value
          ? "Khám phá nghề khác"
          : `Khám phá ${careers.length} nghề nghiệp`}
        <ChevronRight size={16} />
      </button>
      {open && (
        <Modal title="Khám phá nghề em mơ ước" close={() => setOpen(false)}>
          <div className="career-discovery">
            <p>Mỗi nghề là một cuộc phiêu lưu. Em chọn hành trình nào?</p>
            <label className="career-search">
              <Search size={18} />
              <input
                type="search"
                autoFocus
                value={search}
                aria-label="Tìm nghề nghiệp"
                placeholder="Thử tìm: bác sĩ, phi công, họa sĩ…"
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className="career-categories" aria-label="Nhóm nghề nghiệp">
              {["Tất cả", ...categories].map((name) => (
                <button
                  type="button"
                  key={name}
                  aria-pressed={category === name}
                  onClick={() => setCategory(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <small className="career-count" role="status">
              {visible.length} nghề để em khám phá
            </small>
            <div className="career-browser" aria-label="Danh sách nghề nghiệp">
              {visible.map((career) => (
                <button
                  type="button"
                  className="career-card"
                  key={career.id}
                  aria-label={career.name}
                  aria-pressed={value === career.name && !custom}
                  style={
                    {
                      "--career-color": themes[career.category].color,
                    } as CSSProperties
                  }
                  onClick={() => choose(career.name)}
                >
                  <span className="career-card-icon" aria-hidden="true">
                    {career.icon}
                  </span>
                  <strong>{career.name}</strong>
                  <small>{career.category}</small>
                  {value === career.name && !custom && (
                    <Check className="career-card-check" size={17} />
                  )}
                </button>
              ))}
              {!visible.length && (
                <p className="career-no-results">
                  Chưa tìm thấy nghề này. Em có thể viết ước mơ riêng ở bên dưới
                  nhé!
                </p>
              )}
            </div>
            <button
              type="button"
              className="career-custom"
              onClick={() => choose(custom ? value : "", true)}
            >
              🌈 Nghề khác của em <ChevronRight size={17} />
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
