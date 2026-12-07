import type {
  CareerImageInput,
  GenerationResult,
  ImageProvider,
  GenerationPhase,
  GenerationMetadata,
} from "../types";
import { cropImage, toBlob } from "../image";
import { careers } from "../careers";
import { teacherFetch } from "../services/teacher-access";

const phases = new Set([
  "preparing",
  "uploading",
  "submitting",
  "queued",
  "generating",
  "receiving",
  "done",
]);
export class ApiImageProvider implements ImageProvider {
  async generate(
    input: CareerImageInput,
    onProgress: (phase: GenerationPhase) => void = () => {},
  ): Promise<GenerationResult> {
    const requestToken = crypto.randomUUID();
    const polling = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      try {
        const response = await teacherFetch(
          "/api/generation-status/" + requestToken,
          {
            signal: polling.signal,
            cache: "no-store",
          },
        );
        if (response.ok) {
          const data = await response.json();
          if (phases.has(data.phase)) onProgress(data.phase);
        }
      } catch {
        /* Status polling failure must not resubmit the paid request. */
      }
      if (!polling.signal.aborted) timer = setTimeout(poll, 750);
    };
    try {
      onProgress("preparing");
      const edited =
        input.crop.zoom !== 1 ||
        input.crop.rotation !== 0 ||
        input.crop.x !== 0 ||
        input.crop.y !== 0;
      const photo = edited
        ? await toBlob(await cropImage(input.image, input.crop, 1200))
        : await (await fetch(input.image)).blob();
      const career = careers.find(
        (c) => c.id === input.careerId || c.name === input.career,
      );
      const form = new FormData();
      form.append("image", photo, "anh-tham-chieu.png");
      form.append("careerId", career?.id || "custom");
      form.append("customCareer", career ? "" : input.career.trim());
      form.append("requestToken", requestToken);
      form.append("mode", input.mode || "standard");
      onProgress("submitting");
      void poll();
      const response = await teacherFetch("/api/generate-career-image", {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(650000),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        return {
          ok: false,
          error: {
            code: data?.error?.code || "API_REQUEST_FAILED",
            message:
              data?.error?.message ||
              "Không kết nối được máy chủ AI. Vui lòng kiểm tra kết nối hoặc chờ máy chủ khởi động rồi thử lại.",
          },
        };
      }
      if (!response.headers.get("content-type")?.startsWith("image/png"))
        return {
          ok: false,
          error: {
            code: "INVALID_RESPONSE",
            message: "Máy chủ chưa trả về ảnh PNG hợp lệ.",
          },
        };
      const metadata: GenerationMetadata = JSON.parse(
        decodeURIComponent(response.headers.get("X-Generation-Metadata") || ""),
      );
      if (
        typeof metadata.isMock !== "boolean" ||
        typeof metadata.model !== "string"
      )
        throw new Error("Invalid metadata");
      onProgress("receiving");
      const blob = await response.blob();
      onProgress("done");
      return { ok: true, blob, metadata };
    } catch (error) {
      const timedOut =
        error instanceof Error &&
        ["TimeoutError", "AbortError"].includes(error.name);
      return {
        ok: false,
        error: {
          code: timedOut ? "REQUEST_TIMEOUT" : "API_CONNECTION_FAILED",
          message: timedOut
            ? "Yêu cầu đã hết thời gian chờ. Dịch vụ có thể vẫn tính phí; ứng dụng không tự gửi lại."
            : "Không đọc được kết quả hoặc mất kết nối với máy chủ AI. Ảnh gốc và nghề đã chọn vẫn được giữ.",
        },
      };
    } finally {
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event("career-credits-changed"));
      polling.abort();
      if (timer) clearTimeout(timer);
    }
  }
}
