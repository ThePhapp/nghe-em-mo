import {
  BriefcaseBusiness,
  ImagePlus,
  LoaderCircle,
  Sparkles,
  UserRound,
  WandSparkles,
} from "lucide-react";

export function EmptyPreview({ generating }: { generating: boolean }) {
  return (
    <div
      className={`empty-preview ${generating ? "is-generating" : ""}`}
      role="status"
      aria-label={generating ? "Đang tạo ảnh" : "Chưa có ảnh kết quả"}
    >
      <div className="preview-dream" aria-hidden="true">
        <div className="preview-orbit" />
        <Sparkles className="preview-star star-one" size={25} />
        <Sparkles className="preview-star star-two" size={18} />
        <div className="preview-portrait">
          <div className="preview-portrait-image">
            <div className="preview-portrait-halo" />
            {generating ? (
              <LoaderCircle className="spin" size={60} strokeWidth={1.5} />
            ) : (
              <UserRound size={84} strokeWidth={1.3} />
            )}
          </div>
          <div className="preview-portrait-lines">
            <span />
            <span />
          </div>
          <span className="preview-magic">
            <Sparkles size={22} />
          </span>
        </div>
        <span className="preview-career career-doctor">🩺</span>
        <span className="preview-career career-pilot">🚀</span>
        <span className="preview-career career-artist">🎨</span>
        <span className="preview-career career-teacher">🎓</span>
      </div>
      <div className="preview-journey" aria-hidden="true">
        <span>
          <ImagePlus size={19} />
        </span>
        <i />
        <span>
          <BriefcaseBusiness size={19} />
        </span>
        <i />
        <span>
          <WandSparkles size={19} />
        </span>
      </div>
    </div>
  );
}
