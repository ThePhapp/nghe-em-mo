# Hóa thân Nghề nghiệp

Ứng dụng tiếng Việt dành cho hoạt động khám phá nghề nghiệp trong lớp học. React + TypeScript + Vite; ảnh được xử lý bằng Canvas ngay trên thiết bị.

## Chạy ứng dụng

Yêu cầu Node.js 22.15 trở lên và npm.

```sh
npm ci
npm run dev
```

Mở địa chỉ Vite hiển thị, mặc định là `http://localhost:5173`. Để đóng gói và xem bản production:

```sh
npm run build
npm run preview
```

Camera chỉ hoạt động trên `localhost` hoặc HTTPS. Truy cập từ điện thoại bằng địa chỉ IP HTTP trong mạng LAN vẫn tải ảnh được nhưng trình duyệt thường không cho mở camera; cần phục vụ ứng dụng qua HTTPS để chụp trên điện thoại. Triển khai thư mục `dist/` trên máy chủ tĩnh có HTTPS; không cần máy chủ xử lý ảnh cho bản demo.

## Những gì đã hoạt động

- Thêm/xóa nhiều học sinh; tải nhiều ảnh một lần, kéo thả, đổi/xóa ảnh. Kiểm tra JPG/PNG/WebP, tối đa 10 MB/ảnh và ảnh hỏng.
- Chụp trực tiếp, chụp lại, chọn camera, đổi trước/sau; đưa ảnh vào đúng học sinh. Dừng mọi track khi đóng, dùng ảnh, chuyển sang tải ảnh, ẩn trang hoặc rời trang. Nếu yêu cầu quyền trả về sau khi đóng, luồng đó cũng được dừng ngay.
- Cắt khung vuông, phóng to, chỉnh vị trí ngang/dọc, xoay 90° và đặt lại ảnh gốc.
- 16 nghề có tìm kiếm không dấu, nghề riêng, mô tả gợi ý. Mỗi học sinh có tên, nghề, độ tuổi, phong cách, tỉ lệ, bối cảnh và hướng dẫn riêng.
- Tạo ảnh riêng/tạo lại và hàng đợi “Tạo tất cả”; thông báo lỗi theo học sinh; so sánh ảnh gốc với kết quả; bộ sưu tập trong phiên.
- Tải PNG đúng tỉ lệ 1:1 (1080×1080), 4:5 (1080×1350), 9:16 (1080×1920); ZIP chứa ảnh thật, tên tệp bỏ dấu/ký tự không hợp lệ và đánh số để tránh trùng.
- Đổi bất kỳ thiết lập đầu vào sẽ xóa kết quả cũ để tránh tải nhầm. Giao diện đáp ứng máy tính, điện thoại và thao tác cảm ứng.

## Demo và quyền riêng tư

`DemoImageProvider` ghép ảnh học sinh vào thẻ có tên nghề, biểu tượng và màu nền tương ứng. Không thay quần áo, khuôn mặt hay tuổi. Phong cách, độ tuổi, bối cảnh và hướng dẫn chỉ được ghi trên thẻ, chưa được diễn giải bằng AI. Kết quả và tệp PNG luôn có nhãn **“Ảnh demo – chưa kết nối AI”**, cùng chú thích **“Ảnh demo – chưa tạo bằng AI”**.

Không có API AI, khóa API, upload máy chủ, phân tích bên thứ ba hay lưu ảnh vào localStorage/IndexedDB. Dữ liệu ảnh và kết quả chỉ có trong bộ nhớ phiên trình duyệt; tải lại trang sẽ mất dữ liệu. Thư viện, biểu tượng và CSS được đóng gói nội bộ, không tải font/ảnh bên ngoài. Tệp giáo viên chủ động tải xuống được lưu theo cơ chế tải tệp của trình duyệt.

Chỉ sử dụng ảnh học sinh khi đã được phụ huynh/người giám hộ đồng ý.

## Nối dịch vụ tạo ảnh sau này

- `src/types.ts`: `CareerImageInput`, `GenerationResult`, `ImageProvider`. Nhận ảnh, tên học sinh, nghề, tuổi, phong cách, tỉ lệ, bối cảnh, hướng dẫn và vùng cắt. Trả `{ ok: true, blob }` hoặc `{ ok: false, error: { code, message } }`.
- `src/providers/index.ts`: hàm thống nhất `generateCareerImage(input)` và vị trí thay provider, đã có chú thích.
- `src/providers/DemoImageProvider.ts`: triển khai Canvas đang dùng mặc định.
- `src/providers/ApiImageProvider.ts`: khung mã trả lỗi `API_NOT_CONNECTED`, chưa gọi mạng. Sau này triển khai việc gửi ảnh đã căn chỉnh và cấu hình tới endpoint máy chủ của ứng dụng, rồi chuyển provider mặc định tại `index.ts`.

Khóa và lời gọi dịch vụ AI phải nằm ở máy chủ. Không dùng biến `VITE_*` để chứa bí mật. Khi triển khai bản có upload thật, cập nhật nội dung đồng ý và quyền riêng tư cho đúng hành vi mới.

## Kiểm tra

```sh
npm test
npx playwright install chromium
npm run test:e2e
npm run build
```

Playwright chạy các luồng trên Chromium máy tính và cấu hình điện thoại có cảm ứng. Camera dùng luồng Canvas giả lập: kiểm tra chỉ xin quyền sau thao tác, chọn camera, chụp/chụp lại/dùng ảnh, đóng khi đang xin quyền, dừng track, lỗi quyền/không có thiết bị/thiết bị bận. Đây là kiểm thử trình duyệt và phần cứng giả lập; cần nghiệm thu camera thật trên thiết bị triển khai, đặc biệt Safari iOS và bảng tương tác của trường.

## Skill commit

`.agents/skills/commit/SKILL.md` chứa bản sửa skill `/commit`: hỗ trợ chia nhiều commit theo yêu cầu, chỉ stage tệp thuộc công việc, kiểm tra trước commit và không tự push. Có thể dùng lại trong các phiên làm việc ở kho mã này.
