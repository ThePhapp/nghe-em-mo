import { afterEach, expect, it, vi } from "vitest";
import { createGeminiGenerator } from "./gemini.mjs";

afterEach(() => vi.unstubAllGlobals());
it("SDK Google thật gửi đúng hợp đồng Interactions; mọi HTTP đã được giả lập", async () => {
  const calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      calls.push({ url: req.url, body: JSON.parse(await req.text()) });
      return new Response(
        JSON.stringify({
          id: "mock-interaction",
          status: "completed",
          steps: [
            {
              type: "model_output",
              content: [
                {
                  type: "image",
                  mime_type: "image/png",
                  data: Buffer.from("image-only").toString("base64"),
                },
              ],
            },
          ],
        }),
        { headers: { "Content-Type": "application/json" } },
      );
    }),
  );
  const generate = createGeminiGenerator({
    apiKey: "fake-test-key",
    model: "gemini-nano-banana-2.1",
    imageSize: "1K",
    timeoutMs: 1000,
  });
  const output = await generate({
    image: Buffer.from("reference"),
    mimeType: "image/png",
    career: "Bác sĩ",
    ratio: "4:5",
  });
  expect(output.toString()).toBe("image-only");
  expect(calls).toHaveLength(1);
  expect(calls[0].url).toContain("generativelanguage.googleapis.com");
  expect(calls[0].body).toMatchObject({
    model: "gemini-nano-banana-2.1",
    store: false,
    response_format: {
      type: "image",
      aspect_ratio: "4:5",
      image_size: "1K",
      delivery: "inline",
    },
  });
  expect(calls[0].body.input[1]).toMatchObject({
    type: "image",
    data: Buffer.from("reference").toString("base64"),
  });
});
it("SDK không tự thử lại khi HTTP Google trả 429", async () => {
  const fetcher = vi.fn(
    async () =>
      new Response(
        JSON.stringify({ error: { message: "Quota exhausted", code: 429 } }),
        { status: 429, headers: { "Content-Type": "application/json" } },
      ),
  );
  vi.stubGlobal("fetch", fetcher);
  const generate = createGeminiGenerator({
    apiKey: "fake-test-key",
    model: "gemini-nano-banana-2.1",
    imageSize: "1K",
    timeoutMs: 1000,
  });
  await expect(
    generate({
      image: Buffer.from("reference"),
      mimeType: "image/png",
      career: "Bác sĩ",
      ratio: "4:5",
    }),
  ).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
});
