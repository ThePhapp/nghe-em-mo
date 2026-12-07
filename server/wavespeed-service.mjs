import { setTimeout as delay } from "node:timers/promises";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { IMAGE_MODES, imageMode } from "./image-modes.mjs";
export const WAVESPEED_MODEL = IMAGE_MODES.standard.model;
export const WAVESPEED_BASE = "https://api.wavespeed.ai/api/v3";
const invalid = () =>
  Object.assign(new Error("Invalid provider response"), {
    code: "INVALID_PROVIDER_RESPONSE",
  });
const LIMIT = 32 * 1024 * 1024;

// Signed URLs are opaque and may use different hosts. Never attach API credentials.
async function publicUrl(value, resolver) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw invalid();
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443")
  )
    throw invalid();
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await resolver(hostname, { all: true });
  if (
    !addresses.length ||
    addresses.some(({ address }) => {
      if (address.includes(":")) return !/^2[0-9a-f]{3}:/i.test(address);
      const [a, b] = address.split(".").map(Number);
      return (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        a >= 224 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || b === 0)) ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 198 && (b === 18 || b === 19))
      );
    })
  )
    throw invalid();
  return url.href;
}
async function bytes(response) {
  if (!response.ok)
    throw Object.assign(new Error("Image download failed"), {
      status: response.status,
    });
  if (Number(response.headers.get("content-length")) > LIMIT) throw invalid();
  const reader = response.body.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > LIMIT) throw invalid();
      chunks.push(Buffer.from(value));
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks);
}
export function createWaveSpeedGenerator(
  config,
  {
    fetcher = fetch,
    sleep = (ms, signal) => delay(ms, undefined, { signal }),
    resolver = lookup,
  } = {},
) {
  const headers = {
    Authorization: `Bearer ${config.apiKey}`,
    "Content-Type": "application/json",
  };
  async function api(path, { method = "GET", body, signal } = {}) {
    const response = await fetcher(WAVESPEED_BASE + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal,
      redirect: "error",
    });
    if (!response.ok)
      throw Object.assign(new Error("WaveSpeed request failed"), {
        status: response.status,
      });
    const payload = await response.json().catch(() => {
      throw invalid();
    });
    const status = Number(payload.code || 200);
    if (status < 200 || status >= 300)
      throw Object.assign(new Error("WaveSpeed request failed"), { status });
    // Official Node example accepts both the envelope and a direct task object.
    const data = payload.data ?? payload;
    if (!data || typeof data !== "object" || Array.isArray(data))
      throw invalid();
    return data;
  }
  return async ({
    image,
    prompt,
    mode = "standard",
    signal,
    onPhase = () => {},
  }) => {
    const selected = imageMode(mode);
    if (!selected) throw invalid();
    signal?.throwIfAborted();
    onPhase("uploading");
    // Official upload-files-api: ticket -> signed PUT -> reference download_url.
    const ticket = await api("/media/uploads", {
      method: "POST",
      body: {
        filename: "reference.png",
        size: image.length,
        content_type: "image/png",
      },
      signal,
    });
    if (
      ticket.upload?.method !== "PUT" ||
      typeof ticket.download_url !== "string"
    )
      throw invalid();
    const uploadUrl = await publicUrl(ticket.upload.url, resolver);
    await publicUrl(ticket.download_url, resolver);
    const storageHeaders = ticket.upload.headers || {};
    if (
      Object.keys(storageHeaders).some((k) =>
        /authorization|cookie|host|proxy|connection/i.test(k),
      )
    )
      throw invalid();
    const uploaded = await fetcher(uploadUrl, {
      method: "PUT",
      headers: storageHeaders,
      body: image,
      signal,
      redirect: "error",
    });
    if (!uploaded.ok)
      throw Object.assign(new Error("Reference upload failed"), {
        code: "UPLOAD_FAILED",
      });
    onPhase("submitting");
    // Exactly one billed POST. Never resubmit after a timeout or network failure.
    let task = await api("/" + selected.model, {
      method: "POST",
      body: {
        prompt,
        images: [ticket.download_url],
        ...selected.parameters,
        enable_base64_output: true,
      },
      signal,
    });
    if (typeof task.id !== "string" || !/^[a-zA-Z0-9_-]{1,150}$/.test(task.id))
      throw invalid();
    const id = task.id;
    try {
      while (task.status !== "completed") {
        if (
          ["failed", "cancelled", "timeout", "deleted"].includes(task.status)
        ) {
          const message = typeof task.error === "string" ? task.error : "";
          if (/credit|balance|insufficient funds/i.test(message))
            throw Object.assign(new Error("No credit"), { status: 402 });
          throw Object.assign(new Error("Generation failed"), {
            code: "GENERATION_FAILED",
          });
        }
        if (
          !["created", "processing", "pending", "queued"].includes(task.status)
        )
          throw invalid();
        onPhase(task.status === "processing" ? "generating" : "queued");
        await sleep(2000, signal);
        task = await api(`/predictions/${encodeURIComponent(id)}/result`, {
          signal,
        });
      }
      onPhase("receiving");
      const output = task.outputs?.[0];
      if (typeof output !== "string" || !output.length) throw invalid();
      if (output.startsWith("https://")) {
        return await bytes(
          await fetcher(await publicUrl(output, resolver), {
            signal,
            redirect: "error",
          }),
        );
      }
      // enable_base64_output returns naked base64, not a data URI.
      if (
        output.length > (LIMIT * 4) / 3 + 4 ||
        !/^[a-zA-Z0-9+/]+={0,2}$/.test(output)
      )
        throw invalid();
      return Buffer.from(output, "base64");
    } finally {
      // Finished tasks only. Deletion cannot cancel a running job and is best effort.
      if (
        ["completed", "failed", "cancelled", "timeout"].includes(task.status)
      ) {
        try {
          await api("/predictions/delete", {
            method: "POST",
            body: { ids: [id] },
            signal: AbortSignal.timeout(3000),
          });
        } catch {
          /* Provider retention policy still applies. */
        }
      }
    }
  };
}
