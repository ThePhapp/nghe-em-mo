export const careers = [
  {
    name: "Bác sĩ",
    icon: "🩺",
    description: "Áo blouse trắng, ống nghe và không gian bệnh viện sáng.",
    color: "#dff3f5",
  },
  {
    name: "Giáo viên",
    icon: "📚",
    description: "Trang phục lịch sự, lớp học ấm áp với bảng và sách.",
    color: "#fff0d4",
  },
  {
    name: "Công an",
    icon: "👮",
    description: "Đồng phục công an trong khung cảnh thành phố bình yên.",
    color: "#e1efdf",
  },
  {
    name: "Bộ đội",
    icon: "🎖️",
    description: "Quân phục xanh, mũ và không gian thiên nhiên.",
    color: "#e6edda",
  },
  {
    name: "Kỹ sư xây dựng",
    icon: "👷",
    description: "Mũ bảo hộ, áo phản quang tại công trường xây dựng.",
    color: "#fff0d4",
  },
  {
    name: "Lập trình viên",
    icon: "💻",
    description: "Không gian sáng tạo với máy tính và những dòng mã.",
    color: "#e5e9ff",
  },
  {
    name: "Phi công",
    icon: "✈️",
    description: "Đồng phục phi công, bầu trời và những chuyến bay.",
    color: "#e0efff",
  },
  {
    name: "Đầu bếp",
    icon: "👨‍🍳",
    description: "Mũ đầu bếp, tạp dề và căn bếp đầy màu sắc.",
    color: "#ffe9df",
  },
  {
    name: "Họa sĩ",
    icon: "🎨",
    description: "Bảng màu, cọ vẽ trong một xưởng nghệ thuật.",
    color: "#f2e3ff",
  },
  {
    name: "Nhà khoa học",
    icon: "🔬",
    description: "Áo phòng thí nghiệm và những khám phá thú vị.",
    color: "#dff4ed",
  },
  {
    name: "Kiến trúc sư",
    icon: "🏛️",
    description: "Bản vẽ, mô hình và không gian thiết kế sáng tạo.",
    color: "#eee9df",
  },
  {
    name: "Vận động viên",
    icon: "🏅",
    description: "Trang phục thể thao và sân vận động rực rỡ.",
    color: "#e2f2dd",
  },
  {
    name: "Phi hành gia",
    icon: "🚀",
    description: "Bộ đồ phi hành gia giữa những vì sao.",
    color: "#e9e3ff",
  },
  {
    name: "Lính cứu hỏa",
    icon: "🚒",
    description: "Mũ bảo hộ và đồng phục cứu hỏa bên xe chuyên dụng.",
    color: "#ffe3df",
  },
  {
    name: "Ca sĩ",
    icon: "🎤",
    description: "Micro, ánh đèn và một sân khấu đầy sắc màu.",
    color: "#ffe1ed",
  },
  {
    name: "Nông dân",
    icon: "🌱",
    description: "Khu vườn xanh và những mùa thu hoạch hạnh phúc.",
    color: "#e4f3db",
  },
];
export const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
export function safeFilename(name: string, career: string) {
  return (
    `${normalize(name || "hoc-sinh")}-${normalize(career || "nghe-nghiep")}`
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 120) || "hoa-than-nghe-nghiep"
  );
}
