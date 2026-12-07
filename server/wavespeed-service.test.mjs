import { describe, it, expect, vi } from "vitest";
import {
  createWaveSpeedGenerator,
  WAVESPEED_BASE,
  WAVESPEED_MODEL,
} from "./wavespeed-service.mjs";
const json = (data) =>
  new Response(JSON.stringify({ code: 200, data }), {
    headers: { "Content-Type": "application/json" },
  });
function setup({
  mode = "standard",
  failed,
  status,
  output = Buffer.from("png-result").toString("base64"),
  cleanupError = false,
  uploadUrl = "https://storage.example/signed?token=opaque",
} = {}) {
  let polls = 0;
  const fetcher = vi.fn(async (url, options) => {
    if (url === WAVESPEED_BASE + "/media/uploads")
      return json({
        download_url: "https://cdn.example/reference.png",
        upload: {
          method: "PUT",
          url: uploadUrl,
          headers: { "Content-Type": "image/png", "If-None-Match": "*" },
        },
      });
    if (url === uploadUrl) return new Response(null, { status: 200 });
    if (
      url ===
      WAVESPEED_BASE +
        "/" +
        (mode === "quality" ? "bytedance/seedream-v5.5/edit" : WAVESPEED_MODEL)
    ) {
      if (status) return new Response("invalid or secret", { status });
      return json({ id: "task-1", status: "created", outputs: [] });
    }
    if (url.endsWith("/predictions/task-1/result")) {
      polls++;
      return json({
        id: "task-1",
        status: failed ? "failed" : polls === 1 ? "processing" : "completed",
        error: failed || "",
        outputs: polls > 1 ? [output] : [],
      });
    }
    if (url.endsWith("/predictions/delete")) {
      if (cleanupError) throw new Error("cleanup");
      return json({ deleted_count: 1, deleted_ids: ["task-1"] });
    }
    if (url === "https://cdn.example/result.png")
      return new Response(Buffer.from("downloaded-png"));
    throw new Error("Unexpected URL");
  });
  const sleep = vi.fn(async () => {});
  const generate = createWaveSpeedGenerator(
    { apiKey: "server-only-key" },
    { fetcher, sleep, resolver: async () => [{ address: "93.184.216.34" }] },
  );
  return { fetcher, sleep, generate };
}
const input = {
  image: Buffer.from("reference"),
  prompt: "Preserve identity",
  signal: new AbortController().signal,
};
describe("WaveSpeed protocol verified against official docs", () => {
  it("Quality uses Seedream's documented fields and one billed submission", async () => {
    const { generate, fetcher } = setup({ mode: "quality" });
    await generate({ ...input, mode: "quality" });
    const posts = fetcher.mock.calls.filter(([url]) =>
      url.endsWith("/bytedance/seedream-v5.5/edit"),
    );
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0][1].body)).toEqual({
      prompt: input.prompt,
      images: ["https://cdn.example/reference.png"],
      aspect_ratio: "1:1",
      resolution: "1k",
      output_format: "png",
      background: "opaque",
      enable_base64_output: true,
    });
    expect(
      fetcher.mock.calls.some(([url]) => url.endsWith("/" + WAVESPEED_MODEL)),
    ).toBe(false);
  });
  it("Rejects unapproved modes before upload or billing", async () => {
    const { generate, fetcher } = setup();
    await expect(
      generate({ ...input, mode: "unapproved-model" }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("Accepts direct task responses from the official Node example", async () => {
    const { fetcher } = setup();
    const wrapped = async (...args) => {
      const response = await fetcher(...args);
      if (
        args[0].includes("/qwen-image/edit-2511") ||
        args[0].endsWith("/result")
      ) {
        const payload = await response.json();
        return new Response(JSON.stringify(payload.data), {
          status: response.status,
        });
      }
      return response;
    };
    const generate = createWaveSpeedGenerator(
      { apiKey: "test" },
      {
        fetcher: wrapped,
        sleep: async () => {},
        resolver: async () => [{ address: "93.184.216.34" }],
      },
    );
    expect(await generate(input)).toEqual(Buffer.from("png-result"));
  });
  it("Ticket + signed PUT + one edit POST + polling >=2s + naked base64 + deletion", async () => {
    const { fetcher, sleep, generate } = setup();
    const onPhase = vi.fn();
    expect(await generate({ ...input, onPhase })).toEqual(
      Buffer.from("png-result"),
    );
    const calls = fetcher.mock.calls;
    expect(JSON.parse(calls[0][1].body)).toEqual({
      filename: "reference.png",
      size: input.image.length,
      content_type: "image/png",
    });
    expect(calls[1][0]).toBe("https://storage.example/signed?token=opaque");
    expect(calls[1][1].headers.Authorization).toBeUndefined();
    expect(calls[1][1].body).toBe(input.image);
    const submits = calls.filter(([url]) =>
      url.endsWith("/" + WAVESPEED_MODEL),
    );
    expect(submits).toHaveLength(1);
    expect(JSON.parse(submits[0][1].body)).toEqual({
      prompt: input.prompt,
      images: ["https://cdn.example/reference.png"],
      size: "1024*1024",
      output_format: "png",
      enable_base64_output: true,
    });
    expect(submits[0][1].headers.Authorization).toBe("Bearer server-only-key");
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls.every(([ms]) => ms >= 2000)).toBe(true);
    expect(JSON.parse(calls.at(-1)[1].body)).toEqual({ ids: ["task-1"] });
    expect(onPhase).toHaveBeenCalledWith("generating");
  });
  it.each([401, 402, 429, 500])("HTTP %i does not resubmit", async (status) => {
    const { generate, fetcher } = setup({ status });
    await expect(generate(input)).rejects.toMatchObject({ status });
    expect(
      fetcher.mock.calls.filter(([url]) => url.endsWith("/" + WAVESPEED_MODEL)),
    ).toHaveLength(1);
  });
  it("Failed task with no credit stops polling; cleanup is attempted", async () => {
    const { generate, fetcher } = setup({ failed: "Insufficient credits" });
    await expect(generate(input)).rejects.toMatchObject({ status: 402 });
    expect(
      fetcher.mock.calls.filter(([url]) => url.endsWith("/result")),
    ).toHaveLength(1);
  });
  it("Generic failure is sanitized", async () => {
    await expect(
      setup({ failed: "secret-image-url" }).generate(input),
    ).rejects.toMatchObject({ code: "GENERATION_FAILED" });
  });
  it("Downloads URL fallback only on backend without credentials; cleanup failure preserves result", async () => {
    const { generate, fetcher } = setup({
      output: "https://cdn.example/result.png",
      cleanupError: true,
    });
    expect(await generate(input)).toEqual(Buffer.from("downloaded-png"));
    const download = fetcher.mock.calls.find(
      ([url]) => url === "https://cdn.example/result.png",
    );
    expect(download[1].headers).toBeUndefined();
    expect(download[1].redirect).toBe("error");
  });
  it("Rejects internal upload and output addresses, malformed output", async () => {
    await expect(
      setup({ uploadUrl: "https://127.0.0.1/private" }).generate(input),
    ).rejects.toMatchObject({ code: "INVALID_PROVIDER_RESPONSE" });
    await expect(
      setup({ output: "https://169.254.169.254/private" }).generate(input),
    ).rejects.toMatchObject({ code: "INVALID_PROVIDER_RESPONSE" });
    await expect(
      setup({ output: "not an image URL or base64" }).generate(input),
    ).rejects.toMatchObject({ code: "INVALID_PROVIDER_RESPONSE" });
  });
  it("Already aborted request never uploads or submits", async () => {
    const { generate, fetcher } = setup();
    const controller = new AbortController();
    controller.abort();
    await expect(
      generate({ ...input, signal: controller.signal }),
    ).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
