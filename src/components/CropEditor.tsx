import { useEffect, useRef, useState } from "react";
import type { Crop } from "../types";
import { originalCrop } from "../types";
import { cropImage } from "../image";
import { Modal } from "./Modal";
import { RotateCw, Undo2, Check } from "lucide-react";
export function CropEditor({
  image,
  initial,
  close,
  save,
}: {
  image: string;
  initial: Crop;
  close: () => void;
  save: (crop: Crop) => void;
}) {
  const [crop, setCrop] = useState(initial);
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    cropImage(image, crop, 600)
      .then((canvas) => {
        if (active) ref.current?.getContext("2d")?.drawImage(canvas, 0, 0);
      })
      .catch((e) => setError(e.message));
    return () => {
      active = false;
    };
  }, [image, crop]);
  return (
    <Modal title="Căn chỉnh ảnh học sinh" close={close}>
      <p className="muted">
        Phần ảnh trong khung sẽ được dùng trên thẻ minh họa.
      </p>
      <canvas className="crop-canvas" ref={ref} width={600} height={600} />
      <div className="crop-controls">
        {[
          { key: "zoom" as const, label: "Phóng to", min: 1, max: 3 },
          { key: "x" as const, label: "Vị trí ngang", min: -1, max: 1 },
          { key: "y" as const, label: "Vị trí dọc", min: -1, max: 1 },
        ].map((item) => (
          <label key={item.key}>
            {item.label}
            <input
              type="range"
              min={item.min}
              max={item.max}
              step="0.01"
              value={crop[item.key]}
              onChange={(e) =>
                setCrop({ ...crop, [item.key]: Number(e.target.value) })
              }
            />
          </label>
        ))}
      </div>
      <div className="button-row">
        <button
          className="secondary"
          onClick={() =>
            setCrop({ ...crop, rotation: (crop.rotation + 90) % 360 })
          }
        >
          <RotateCw size={17} /> Xoay 90°
        </button>
        <button
          className="secondary"
          onClick={() => setCrop({ ...originalCrop })}
        >
          <Undo2 size={17} /> Ảnh gốc
        </button>
        <button
          className="primary"
          disabled={!!error}
          onClick={() => save(crop)}
        >
          <Check size={17} /> Dùng vùng cắt
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Modal>
  );
}
