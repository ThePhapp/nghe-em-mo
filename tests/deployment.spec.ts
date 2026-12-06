import { test, expect } from "@playwright/test";
import { createApp } from "../server/app.mjs";
import { readConfig } from "../server/config.mjs";
import type { Server } from "node:http";

let server: Server;
let backend: string;
test.beforeAll(async () => {
  // A real cross-origin HTTP server, explicitly Mock: never uses the local AI key.
  const app = createApp(
    readConfig({
      AI_PROVIDER: "mock",
      TEACHER_ACCESS_CODE: "test-teacher-code-only",
      ALLOWED_ORIGINS: "http://localhost:5173",
    }),
  );
  server = await new Promise<Server>((resolve) => {
    const running = app.listen(0, "127.0.0.1", () => resolve(running));
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Missing test server port");
  backend = `http://127.0.0.1:${address.port}`;
});
test.afterAll(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) =>
    server ? server.close(() => resolve()) : resolve(),
  );
});

test("Hai origin thực: preflight, upload, metadata, PNG và polling", async ({
  page,
}) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { ready: true, isMock: true } }),
  );
  await page.goto("/");
  const result = await page.evaluate(async (base) => {
    const ping = await (
      await fetch(base + "/api/ping", { cache: "no-store" })
    ).json();
    if (ping.ok !== true || ping.status !== "ok")
      throw new Error("Cross-origin ping failed");
    const login = await fetch(base + "/api/teacher/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: "test-teacher-code-only" }),
    });
    const session = await login.json();
    if (!login.ok) throw new Error("Teacher login failed");
    const authorization = { Authorization: `Bearer ${session.token}` };
    const canvas = document.createElement("canvas");
    canvas.width = 100;
    canvas.height = 125;
    canvas.getContext("2d")!.fillRect(0, 0, 100, 125);
    const blob = await new Promise<Blob>((resolve) =>
      canvas.toBlob((b) => resolve(b!), "image/png"),
    );
    const token = crypto.randomUUID();
    const form = new FormData();
    form.append("image", blob, "reference.png");
    form.append("careerId", "doctor");
    form.append("requestToken", token);
    form.append("consent", "true");
    // JSON content type forces browser CORS preflight; malformed upload stays free.
    const response = await fetch(base + "/api/generate-career-image", {
      method: "POST",
      headers: { ...authorization, "Content-Type": "application/json" },
      body: "{}",
    });
    const error = await response.json();
    const created = await fetch(base + "/api/generate-career-image", {
      method: "POST",
      headers: authorization,
      body: form,
    });
    const metadata = JSON.parse(
      decodeURIComponent(created.headers.get("X-Generation-Metadata") || ""),
    );
    const png = new Uint8Array(await created.arrayBuffer());
    const status = await (
      await fetch(base + "/api/generation-status/" + token, {
        headers: authorization,
      })
    ).json();
    const transfer = await (
      await fetch(base + "/api/photo-transfers", {
        method: "POST",
        headers: authorization,
      })
    ).json();
    const uploaded = await fetch(base + "/api/photo-transfer-upload", {
      method: "POST",
      headers: { "X-Photo-Transfer": transfer.uploadToken },
      body: (() => {
        const data = new FormData();
        data.append("image", blob, "phone.png");
        data.append("consent", "true");
        return data;
      })(),
    });
    const transferred = await fetch(
      base + `/api/photo-transfers/${transfer.id}/image`,
      { headers: authorization },
    );
    await fetch(base + `/api/photo-transfers/${transfer.id}/close`, {
      method: "POST",
      headers: authorization,
    });
    const closed = await fetch(base + "/api/photo-transfer-info", {
      headers: { "X-Photo-Transfer": transfer.uploadToken },
    });
    return {
      transferStatus: uploaded.status,
      transferredType: transferred.headers.get("content-type"),
      transferClosed: closed.status,
      status: created.status,
      metadata,
      signature: [...png.slice(0, 4)],
      phase: status.phase,
      invalidUpload: error.error.code,
    };
  }, backend);
  expect(result).toMatchObject({
    transferStatus: 200,
    transferredType: "image/png",
    transferClosed: 410,
    status: 200,
    metadata: { isMock: true, estimatedCostUsd: 0 },
    signature: [137, 80, 78, 71],
    phase: "done",
    invalidUpload: "MISSING_IMAGE",
  });
});
