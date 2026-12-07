export const IMAGE_MODES = Object.freeze({
  standard: Object.freeze({
    model: "wavespeed-ai/flux-2-pro/edit",
    price: 0.06,
    parameters: Object.freeze({ size: "1024*1024" }),
  }),
  fast: Object.freeze({
    model: "wavespeed-ai/qwen-image/edit-2511",
    price: 0.02,
    parameters: Object.freeze({ size: "1024*1024", output_format: "png" }),
  }),
});
export const imageMode = (mode) =>
  typeof mode === "string" && Object.hasOwn(IMAGE_MODES, mode)
    ? IMAGE_MODES[mode]
    : undefined;
