import { readConfig } from "./config.mjs";
import { createApp } from "./app.mjs";

const config = readConfig();
const server = createApp(config).listen(config.port, config.host, () => {
  console.log(
    `Máy chủ AI: http://${config.host}:${config.port} · ${config.provider} · ${config.model}`,
  );
  if (config.provider !== "mock" && !config.apiKey)
    console.log(
      "Chưa có API key. Điền khóa của nhà cung cấp trong .env hoặc chọn AI_PROVIDER=mock.",
    );
});
server.requestTimeout = config.timeoutMs + 30000;
server.on("error", (error) => {
  console.error(
    error.code === "EADDRINUSE"
      ? `Cổng API ${config.port} đang được dùng. Hãy dừng máy chủ cũ hoặc đổi API_PORT trong .env.`
      : "Không khởi động được máy chủ API. Kiểm tra cấu hình .env.",
  );
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () => {
    server.close();
    server.closeAllConnections();
  });
