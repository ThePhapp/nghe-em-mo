export function failure(res, status, code, message) {
  return res.status(status).json({ ok: false, error: { code, message } });
}
export function providerError(error) {
  if (error.code === "GENERATION_FAILED")
    return [
      502,
      "GENERATION_FAILED",
      "WaveSpeed không tạo được ảnh. Ảnh gốc vẫn được giữ; ứng dụng không tự tạo lại hoặc đổi model.",
    ];
  if (error.code === "UPLOAD_FAILED")
    return [
      502,
      "UPLOAD_FAILED",
      "Chưa tải được ảnh tham chiếu tới WaveSpeed. Chưa gửi yêu cầu tạo ảnh.",
    ];
  const status = Number(
    error.status ?? error.statusCode ?? error.response?.status,
  );
  if (/timeout|abort/i.test(error.name || ""))
    return [
      504,
      "AI_TIMEOUT",
      "Tạo ảnh đã hết thời gian chờ hoặc bị ngắt. Dịch vụ có thể vẫn tính phí; ứng dụng không tự gửi lại.",
    ];
  if (error.code === "CONTENT_REJECTED" || status === 422)
    return [
      422,
      "CONTENT_REJECTED",
      "Dịch vụ chưa chấp nhận ảnh hoặc yêu cầu này. Hãy dùng ảnh rõ mặt, phù hợp và thử nghề khác.",
    ];
  if (status === 401 || status === 403)
    return [
      502,
      "AI_ACCESS_DENIED",
      "API key không hợp lệ hoặc chưa được cấp quyền. Kiểm tra khóa của nhà cung cấp trong .env.",
    ];
  if (status === 402)
    return [
      402,
      "AI_CREDIT_EXHAUSTED",
      "Tài khoản API đã hết credit. Vui lòng kiểm tra thanh toán trước khi thử lại.",
    ];
  if (status === 429)
    return [
      429,
      "AI_QUOTA_EXCEEDED",
      "Đã vượt giới hạn lượt gọi của dịch vụ AI. Vui lòng kiểm tra quota và thử lại sau.",
    ];
  if (status === 404)
    return [
      502,
      "AI_MODEL_UNAVAILABLE",
      "Mô hình đã chọn chưa khả dụng cho tài khoản. Ứng dụng không tự đổi model.",
    ];
  if (
    error.code === "INVALID_PROVIDER_RESPONSE" ||
    error.code === "NO_IMAGE_RETURNED"
  )
    return [
      502,
      "INVALID_AI_IMAGE",
      "Dịch vụ không trả về dữ liệu ảnh riêng tư hợp lệ. Không có URL ảnh công khai nào được chuyển cho trình duyệt.",
    ];
  return [
    502,
    "AI_UNAVAILABLE",
    "Mất kết nối hoặc dịch vụ AI tạm thời gặp lỗi. Ảnh gốc và nghề đã chọn vẫn được giữ.",
  ];
}
