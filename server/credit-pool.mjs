const round = (v) => Math.round(v * 1e6) / 1e6;
export function createCreditPool(
  config,
  { fetcher = fetch, now = Date.now } = {},
) {
  const seen = new Set();
  const slots = (config.apiKeys || [config.apiKey, "", ""]).map((key, i) => {
    const duplicate = !!key && seen.has(key);
    if (key) seen.add(key);
    return {
      id: i + 1,
      key,
      configured: !!key && !duplicate,
      duplicate,
      balance: config.initialBalances?.[i] ?? [0.577, 1, 1][i],
      source: "estimate",
      updatedAt: null,
      invalid: false,
      error: "",
    };
  });
  let current = Math.max(
      0,
      slots.findIndex((slot) => slot.configured),
    ),
    busy = false,
    refreshing,
    lastRefresh = -Infinity;
  function lockedReason(slot) {
    if (!slot.configured)
      return slot.duplicate ? "Trùng key khác" : "Chưa cấu hình key";
    if (slot.invalid) return "Key không hợp lệ";
    if (slot.balance + 1e-8 < (config.creditThreshold ?? 0.1))
      return "Đã khóa: số dư dưới ngưỡng";
    return "";
  }
  function snapshot() {
    return {
      isMock: config.provider === "mock",
      busy,
      activeSlot: slots[current]?.configured ? current + 1 : null,
      threshold: config.creditThreshold ?? 0.1,
      prices: config.modePrices ?? { standard: 0.06, fast: 0.02 },
      slots: slots.map(({ key, ...slot }) => ({
        ...slot,
        locked: !!lockedReason(slot),
        lockedReason: lockedReason(slot),
      })),
    };
  }
  async function read() {
    if (config.provider === "mock") return;
    await Promise.all(
      slots
        .filter((s) => s.configured)
        .map(async (s) => {
          try {
            const r = await fetcher("https://api.wavespeed.ai/api/v3/balance", {
              headers: { Authorization: `Bearer ${s.key}` },
              signal: AbortSignal.timeout(5000),
              redirect: "error",
            });
            if (r.status === 401) {
              s.invalid = true;
              s.error = "API key không hợp lệ";
              return;
            }
            const d = await r.json();
            if (
              !r.ok ||
              Number(d.code || 200) !== 200 ||
              typeof d.data?.balance !== "number" ||
              !Number.isFinite(d.data.balance) ||
              d.data.balance < 0
            )
              throw new Error();
            s.balance = round(d.data.balance);
            s.source = "wavespeed";
            s.updatedAt = now();
            s.invalid = false;
            s.error = "";
          } catch {
            s.error = "Chưa đọc được số dư thực; đang dùng ước tính";
          }
        }),
    );
    lastRefresh = now();
  }
  async function refresh() {
    if (busy || now() - lastRefresh < 30000) return snapshot();
    if (!refreshing)
      refreshing = read().finally(() => {
        refreshing = undefined;
      });
    await refreshing;
    return snapshot();
  }
  async function reserve(cost) {
    if (busy) throw Object.assign(new Error("Busy"), { status: 429 });
    busy = true;
    try {
      if (refreshing) await refreshing;
      await read();
      const order = [...slots.slice(current), ...slots.slice(0, current)];
      const threshold = Math.max(cost, config.creditThreshold ?? 0.1);
      const slot = order.find(
        (s) => s.configured && !s.invalid && s.balance + 1e-8 >= threshold,
      );
      if (!slot)
        throw Object.assign(new Error("Credit exhausted"), { status: 402 });
      current = slot.id - 1;
      let settled = false;
      return {
        key: slot.key,
        id: slot.id,
        settle(success, error) {
          if (settled) return;
          settled = true;
          if (success) {
            slot.balance = Math.max(0, round(slot.balance - cost));
            slot.source = "estimate";
            slot.updatedAt = now();
          }
          if (Number(error?.status) === 402) {
            slot.balance = 0;
            slot.source = "estimate";
            current = (current + 1) % slots.length;
          }
          if ([401, 403].includes(Number(error?.status))) {
            slot.invalid = true;
            current = (current + 1) % slots.length;
          }
          if (success && slot.balance + 1e-8 < threshold) {
            const next = [
              ...slots.slice(current + 1),
              ...slots.slice(0, current),
            ].find(
              (s) =>
                s.configured && !s.invalid && s.balance + 1e-8 >= threshold,
            );
            if (next) current = next.id - 1;
          }
          busy = false;
        },
      };
    } catch (error) {
      busy = false;
      throw error;
    }
  }
  function select(id) {
    // Synchronous check and switch: never change the credential of an active job.
    if (busy || refreshing)
      throw Object.assign(
        new Error("Đang xử lý. Vui lòng chờ trước khi đổi API."),
        {
          status: 409,
          code: "CREDIT_POOL_BUSY",
        },
      );
    const slot = slots.find((s) => s.id === id);
    if (!slot)
      throw Object.assign(new Error("Tài khoản API không hợp lệ."), {
        status: 400,
        code: "INVALID_API_SLOT",
      });
    if (lockedReason(slot))
      throw Object.assign(new Error(lockedReason(slot)), {
        status: 409,
        code: "API_SLOT_LOCKED",
      });
    current = slot.id - 1;
    return snapshot();
  }
  return { snapshot, refresh, reserve, select };
}
