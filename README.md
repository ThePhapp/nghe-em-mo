# Hóa thân Nghề nghiệp

Ứng dụng tiếng Việt React/TypeScript + Express: tải/kéo thả ảnh JPG, PNG, WebP (10 MB), chụp camera trước/sau, cắt/phóng to/xoay, chọn một trong 34 nghề hoặc nhập nghề riêng, tạo từng ảnh hoặc hàng đợi, tải PNG và ZIP. Giữ giao diện hiện tại: ảnh và nghề bên trái, toàn bộ khung kết quả bên phải. Ảnh gốc và nghề vẫn được giữ khi lỗi.

## Chạy dự án

Cần Node.js 22.12+ và npm.

```powershell
npm install
Copy-Item .env.example .env # Chỉ khi chưa có .env; giữ nguyên khóa đang có.
npm run dev
```

Mở URL Vite in trong terminal (thường http://localhost:5173). Vite chuyển `/api` sang Express cổng 3001. `npm run build` rồi `npm start` phục vụ bản build từ backend. Camera trên điện thoại cần HTTPS (localhost được miễn); dùng chứng chỉ/tunnel HTTPS tin cậy khi truy cập qua mạng LAN. Nút tải ảnh vẫn hoạt động khi thiết bị không có camera hoặc từ chối quyền.

`npm install` tải model phát hiện khuôn mặt công khai về `public/vision/face_detector.tflite` và sao chép WASM từ dependency. Kiểm tra mờ/thiếu sáng và số khuôn mặt chạy trên thiết bị, chỉ cảnh báo; không tạo dữ liệu nhận dạng. Trình duyệt không gửi ảnh đến MediaPipe hoặc Google. Nếu thiếu model, chạy `npm run prepare:vision`.

## Bật WaveSpeed AI

Tạo tài khoản, nạp credit và lấy khóa ở [WaveSpeed AI](https://wavespeed.ai/accesskey). Điền **phía máy chủ** trong `.env`:

```dotenv
AI_PROVIDER=wavespeed
AI_MODEL=wavespeed-ai/flux-2-klein-4b/edit
WAVESPEED_API_KEY=your-server-api-key
AI_TIMEOUT=120000
MAX_IMAGE_SIZE=10485760
MAX_GENERATIONS_PER_DAY=100
AI_UNIT_PRICE_USD=0.012
```

Khởi động lại backend sau khi đổi cấu hình. Không dùng biến `VITE_` cho khóa. Không cần Fal.ai hoặc Gemini, không có SDK Google tạo ảnh. Mặc định `AI_PROVIDER=mock`, kể cả khi đã điền key; chỉ bật dịch vụ thật khi chủ động đổi cấu hình. Mock dùng Sharp tạo PNG có nhãn **MOCK — ẢNH MÔ PHỎNG**, không đổi khuôn mặt/trang phục/bối cảnh và không gọi nhà cung cấp AI. Nó vẫn đi qua backend ứng dụng để kiểm tra toàn bộ luồng miễn phí.

Theo [tài liệu model chính thức](https://wavespeed.ai/docs/docs-api/wavespeed-ai/flux-2-klein-4b/edit), giá tham khảo là **0,012 USD/ảnh**. `AI_UNIT_PRICE_USD` cho phép cập nhật ước tính; không phải hóa đơn thực tế. Mỗi yêu cầu chỉ tạo một ảnh, không có LLM tạo prompt, không tự đổi model và không tự retry. Thời gian hiển thị được đo từ backend (gồm xử lý, tải ảnh, hàng đợi nhà cung cấp, nhận kết quả và dọn task), không giả phần trăm/thời gian hoàn thành. Mục tiêu 5–15 giây không được bảo đảm.

## Giao thức đã triển khai

Base URL cố định: `https://api.wavespeed.ai/api/v3`.

1. [Upload](https://wavespeed.ai/docs/upload-files-api): `POST /media/uploads` với `{filename,size,content_type}` và Bearer key. Nhận `data.upload.{method,url,headers}` và `data.download_url`.
2. `PUT` ảnh PNG đã bỏ EXIF tới URL ký sẵn với đúng header trả về; **không đính kèm API key**. Không ghi URL hoặc ảnh vào log.
3. Một lần `POST /wavespeed-ai/flux-2-klein-4b/edit` với `{prompt,images:[download_url],size:"1024*1024",enable_base64_output:true}`. Ảnh tham chiếu chuẩn hóa tối đa 1536 px; prompt ưu tiên giữ nguyên mặt, tuổi, tóc và biểu cảm, đổi trang phục/phụ kiện/bối cảnh.
4. [Polling](https://wavespeed.ai/docs/get-result): `GET /predictions/{id}/result`, cách nhau tối thiểu 2 giây; trạng thái `completed` thành công; `failed`, `cancelled`, `timeout`, `deleted` kết thúc lỗi. Polling lỗi không gửi lại yêu cầu tạo ảnh.
5. Đọc `data.outputs[0]`, mặc định [base64 không có tiền tố](https://wavespeed.ai/docs/base64-output). Nếu nhà cung cấp trả URL, tải về từ backend, giới hạn dung lượng, từ chối mạng nội bộ và redirect. Trình duyệt chỉ nhận PNG cùng nguồn, không nhận URL tham chiếu/kết quả của nhà cung cấp.
6. Sau khi task kết thúc, gọi [POST /predictions/delete](https://wavespeed.ai/docs/delete-task) với `{ids:[id]}` một lần để yêu cầu xóa. Thất bại dọn task không làm mất ảnh đã tạo; đây không phải API hủy task đang chạy.

Lỗi khóa/quyền, hết credit, giới hạn lượt, timeout, upload, tạo ảnh thất bại hoặc kết quả hỏng được chuyển thành thông báo tiếng Việt không lộ phản hồi nhạy cảm. Timeout/mất mạng có thể xảy ra sau khi nhà cung cấp tiếp nhận và tính phí: kiểm tra lịch sử WaveSpeed trước khi tự bấm tạo lại. App không tự gửi lại. Chặn đồng thời ở giao diện và backend; token chống lặp giữ 24 giờ trong bộ nhớ, giới hạn ngày cũng trong bộ nhớ (đặt lại khi khởi động server). Khi triển khai nhiều instance, cần kho giới hạn/token dùng chung và xác thực người dùng ở tầng triển khai; không mở server này trực tiếp cho Internet không giới hạn.

## Quyền riêng tư và độ giống khuôn mặt

Cần đánh dấu đồng ý sử dụng ảnh trước khi tạo. Ảnh chỉ được xử lý trong bộ nhớ, không lưu vào localStorage, ổ đĩa hoặc cơ sở dữ liệu ứng dụng. Đổi ảnh/xóa học sinh sẽ bỏ kết quả cũ và thu hồi URL blob. Tải lại trang xóa phiên trình duyệt; camera dừng khi đóng, dùng ảnh hoặc rời trang. Tên nghề được giải quyết ở server và prompt không chứa tên học sinh. Không lưu embedding hay dùng ảnh để huấn luyện trong ứng dụng.

Với chế độ thật, **WaveSpeed nhận ảnh tham chiếu**. Theo [chính sách lưu giữ](https://wavespeed.ai/docs/data-retention-policy), media tạo ra có thể được giữ tối đa 7 ngày; một số metadata/log phục vụ thanh toán, bảo mật có thể được giữ lâu hơn. Việc yêu cầu xóa task không bảo đảm xóa ngay mọi bản sao/CDN hoặc ảnh upload. Không cam kết nhà cung cấp không lưu/không huấn luyện nếu chưa có thỏa thuận xác nhận; giáo viên cần xem chính sách trước khi xin đồng ý và sử dụng ảnh học sinh. Model chỉnh sửa có thể thay đổi nét mặt: không có bảo đảm giữ danh tính tuyệt đối, cần xem kết quả trước khi dùng.

## Các module

- `src/components/Camera.tsx`, `CropEditor.tsx`, `src/image.ts`: camera, cắt/xoay, xử lý ảnh trong trình duyệt.
- `src/services/image-quality.ts`: cảnh báo chất lượng/khuôn mặt chạy cục bộ.
- `shared/careers.json`: dữ liệu nghề dùng chung; `server/prompt-builder.mjs`: prompt tiếng Anh, không gọi LLM.
- `src/providers/ApiImageProvider.ts`: giao diện thống nhất `generateCareerImage(input,onProgress)`, ảnh đi qua server.
- `server/config.mjs`, `server/providers.mjs`: cấu hình và chọn Mock/WaveSpeed; thêm provider tại đây khi cần, không sửa UI.
- `server/wavespeed-service.mjs`: upload, edit, polling, nhận ảnh và yêu cầu dọn task.
- `server/generation-controller.mjs`, `image-processing.mjs`, `errors.mjs`: đồng ý, kiểm tra ảnh, trạng thái, chống trùng, giới hạn, đo thời gian/ước tính chi phí và xử lý lỗi.
- `src/App.tsx`: giữ bố cục và thao tác hiện tại, tải PNG/ZIP.

## Kiểm tra

```powershell
npm test
npm run build
npm run test:e2e
```

Unit/integration test dùng HTTP giả lập, không gọi AI thật; kiểm tra đúng ticket, signed PUT, body model, polling, base64/URL, dọn task, lỗi, consent, chống trùng và Mock PNG. Playwright kiểm tra desktop và viewport điện thoại, upload/camera giả lập/cắt/xoay, từng ảnh/hàng đợi, PNG/ZIP và lỗi. Kiểm thử giả lập không thay thế kiểm tra camera trên thiết bị vật lý. Chỉ kiểm chứng chất lượng ảnh thực tế sau khi điền khóa và chủ động tạo một ảnh có tính phí.
