# Hóa thân Nghề nghiệp

Ứng dụng React/Vite và máy chủ Node.js/Express. Tải/chụp ảnh → chọn nghề → Nano Banana 2.1 đổi trang phục/bối cảnh, ưu tiên giữ nét mặt và độ tuổi hiện tại. Khuôn mặt không được bảo đảm giống tuyệt đối; giáo viên cần xem lại kết quả.

## Thiết lập

Yêu cầu Node.js 22.15 trở lên. Thư viện đã được cài đặt. Khi clone kho mã mới, chạy `npm ci` rồi sao chép `.env.example` thành `.env`.

File `.env` ở thư mục gốc đã được tạo, để trống API key và không được Git theo dõi. Điền khóa từ [Google AI Studio](https://aistudio.google.com/api-keys):

```env
GEMINI_API_KEY=dan_khoa_cua_ban_vao_day
GEMINI_IMAGE_MODEL=gemini-nano-banana-2.1
GEMINI_IMAGE_SIZE=1K
API_HOST=127.0.0.1
API_PORT=3001
GEMINI_TIMEOUT_MS=180000
MAX_GENERATIONS_PER_DAY=100
```

Project Google cần bật thanh toán và quyền truy cập mô hình. Không gửi API key vào chat, không đặt khóa trong biến `VITE_*` hoặc React. Sau khi sửa `.env`, dừng tiến trình cũ bằng Ctrl+C rồi chạy lại:

```sh
npm run dev
```

Lệnh này chạy cả API ở cổng 3001 và giao diện mặc định `http://localhost:5173`. Vite chuyển tiếp `/api` tới máy chủ cùng máy. Nếu cổng giao diện bận, dùng cổng thay thế Vite in ra. Không chạy nhiều máy chủ API trên cổng 3001.

- Chỉ frontend: `npm run dev:web` (cần API chạy riêng).
- Chỉ API: `npm run dev:api`.
- Kiểm tra không tốn phí: `http://127.0.0.1:3001/api/health`. `ready: true` chỉ xác nhận có khóa, không xác nhận Google đã chấp nhận khóa/quota.
- Chưa có khóa: nút tạo báo cách điền `GEMINI_API_KEY`, không tự tạo ảnh Canvas hay chuyển model.

Bản production: chạy `npm run build`, sau đó `npm start`, mở `http://127.0.0.1:3001`. Express phục vụ cả frontend và API. Camera điện thoại cần HTTPS. API mặc định chỉ lắng nghe loopback; triển khai công khai cần HTTPS/reverse proxy và đăng nhập/phân quyền giáo viên trước khi mở endpoint tính phí.

## Tính năng

- Thêm/xóa học sinh, tải/kéo thả nhiều JPG/PNG/WebP, tối đa 10 MB/ảnh.
- Chụp/chụp lại/chuyển camera; dừng camera khi đóng, dùng ảnh hoặc rời màn hình. Không có camera vẫn tải ảnh được.
- Cắt, phóng to, xoay, đặt lại. Nếu chưa chỉnh vùng cắt, gửi toàn bộ ảnh gốc để giữ thông tin khuôn mặt và cơ thể.
- Chọn 16 nghề hoặc nhập nghề riêng. Không nhập tên, chọn tuổi hoặc tùy chỉnh khác.
- Tạo riêng/tạo lại/hàng đợi cả lớp; tải PNG thật và ZIP. Tên tệp gồm số học sinh + nghề, bỏ dấu/ký tự không hợp lệ.
- Ảnh phủ kín khung bên phải, không thêm chữ; nút tải PNG bên trái. Mặc định yêu cầu 4:5, 1K; số pixel thực tế theo kết quả Google.
- Đổi ảnh/vùng cắt/nghề xóa kết quả cũ. Thông báo tiếng Việt cho lỗi thiếu khóa, quyền/thanh toán, quota, model, không có ảnh và quá thời gian chờ.

## Luồng AI và quyền riêng tư

`ApiImageProvider` gửi FormData tới `/api/generate-career-image` cùng nguồn. SDK Google và API key chỉ có trên máy chủ, không nằm trong bundle frontend.

Máy chủ kiểm tra ảnh bằng Sharp, bỏ metadata, thu nhỏ tối đa 2048px mỗi chiều, gửi ảnh + nghề tới `gemini-nano-banana-2.1` qua Interactions API. Hướng dẫn yêu cầu giữ nét mặt, tóc, màu da, biểu cảm, độ tuổi; chỉ thay trang phục/phụ kiện/bối cảnh. Không chèn chữ, không bật Search/tools; kết quả chuẩn hóa thành PNG.

**Khi bấm tạo, ảnh được gửi qua máy chủ tới Google**, không còn chỉ xử lý trong trình duyệt. Ứng dụng không ghi ảnh lên ổ đĩa, không ghi ảnh/key vào log, không lưu ảnh trong localStorage/IndexedDB. Upload chỉ dùng bộ nhớ tạm; API trả `Cache-Control: no-store`.

Yêu cầu Google đặt `store: false` để không lưu tương tác phục vụ truy xuất lại; đây không phải cam kết không có bất kỳ lưu giữ vận hành nào từ Google. Xem [điều khoản dữ liệu](https://aistudio.google.com/docs/terms).

Chỉ sử dụng ảnh học sinh khi phụ huynh/người giám hộ đã đồng ý với việc gửi ảnh tới dịch vụ AI. Tải lại trang sẽ mất ảnh và kết quả chưa tải xuống.

## Kiểm soát chi phí

- Mặc định 1K; đổi `GEMINI_IMAGE_SIZE` thành `2K`/`4K` rồi khởi động lại nếu cần. Kích thước cao hơn tăng phí.
- Chỉ xử lý một yêu cầu AI tại một thời điểm; frontend xếp hàng từng học sinh.
- Mặc định 100 lần gửi Google mỗi ngày UTC, tính cả yêu cầu đã gửi nhưng lỗi. Bộ đếm chỉ áp dụng cho tiến trình này, nằm trong bộ nhớ và đặt lại khi khởi động; không phải hạn mức thanh toán Google.
- SDK và frontend không tự thử lại. Bấm tạo lại là yêu cầu mới, có thể tính phí.
- Hết thời gian chờ/ngắt kết nối không bảo đảm Google dừng xử lý hoặc không tính phí.

## Cấu trúc

- `src/providers/index.ts`: hàm `generateCareerImage(input)`, dùng `ApiImageProvider` mặc định.
- `src/providers/ApiImageProvider.ts`: chuẩn bị ảnh, gửi multipart, đọc PNG/lỗi.
- `server/app.mjs`: endpoint, kiểm tra ảnh, giới hạn đồng thời/ngày, chuẩn hóa PNG.
- `server/gemini.mjs`: SDK Google, hướng dẫn từng nghề, tắt thử lại, `store: false`, ảnh inline.
- `server/config.mjs`: đọc `.env`, không in khóa.
- `src/providers/DemoImageProvider.ts`: Canvas cũ chỉ giữ tham khảo, không dùng để tạo hiện tại.

Tài liệu chính thức: [chỉnh sửa ảnh](https://aistudio.google.com/docs/image-generation), [Nano Banana 2.1](https://aistudio.google.com/docs/models/gemini-nano-banana-2.1), [API key](https://aistudio.google.com/docs/api-key).

## Kiểm tra

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Kiểm thử dùng ảnh nhân tạo, khóa giả và provider/HTTP giả lập. SDK Google thật chạy với `fetch` giả lập để kiểm tra hợp đồng Interactions và không thử lại HTTP 429. Playwright chặn endpoint AI để kiểm tra máy tính/điện thoại, camera, hàng đợi, PNG/ZIP, lỗi thiếu khóa/quota và không gửi key từ frontend. Không kiểm thử nào gọi Google thật hoặc dùng key trong `.env`.

Chưa kiểm chứng chất lượng hóa thân thực tế khi chưa điền khóa. Cần chạy một ảnh được phép sử dụng sau khi bật thanh toán. Camera đã kiểm tra bằng phần cứng giả lập, cần nghiệm thu trên thiết bị thật.

Skill commit: `.agents/skills/commit/SKILL.md` hỗ trợ chia commit theo nhóm thay đổi, chỉ stage tệp thuộc công việc, kiểm tra trước commit và không tự push.
