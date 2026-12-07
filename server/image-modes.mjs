export const IMAGE_MODES = Object.freeze({
  standard: Object.freeze({
    model: "wavespeed-ai/qwen-image/edit-2511",
    price: 0.02,
    parameters: Object.freeze({ size: "1024*1024", output_format: "png" }),
  }),
  quality: Object.freeze({
    model: "bytedance/seedream-v5.5/edit",
    price: 0.0266,
    parameters: Object.freeze({
      aspect_ratio: "1:1",
      resolution: "1k",
      output_format: "png",
      background: "opaque",
    }),
  }),
});
export const imageMode = (mode) =>
  typeof mode === "string" && Object.hasOwn(IMAGE_MODES, mode)
    ? IMAGE_MODES[mode]
    : undefined;
