import sharp from "sharp";
import { createWaveSpeedGenerator } from "./wavespeed-service.mjs";

export function createImageProvider(config) {
  if (config.provider === "wavespeed")
    return (input) =>
      createWaveSpeedGenerator({
        ...config,
        apiKey: input.apiKey || config.apiKey,
      })(input);
  return async ({ image, onPhase = () => {} }) => {
    onPhase("receiving");
    const label = Buffer.from(
      '<svg width="1024" height="1024"><rect y="926" width="1024" height="98" fill="#13254e"/><text x="512" y="966" text-anchor="middle" font-family="sans-serif" font-size="27" fill="white">MOCK — ẢNH MÔ PHỎNG</text><text x="512" y="1000" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#d6e2ff">Chưa thay trang phục hoặc bối cảnh bằng AI</text></svg>',
    );
    return sharp(image)
      .resize(1024, 1024, { fit: "contain", background: "#ecf1ff" })
      .composite([{ input: label }])
      .png()
      .toBuffer();
  };
}
