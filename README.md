# Hóa thân Nghề nghiệp

Ứng dụng tiếng Việt React/TypeScript + Express: tải/kéo thả ảnh JPG, PNG, WebP (10 MB), chụp camera trước/sau, cắt/phóng to/xoay, chọn một trong 34 nghề hoặc nhập nghề riêng, tạo từng ảnh hoặc hàng đợi, tải PNG và ZIP. Giữ giao diện hiện tại: ảnh và nghề bên trái, toàn bộ khung kết quả bên phải. Ảnh gốc và nghề vẫn được giữ khi lỗi.

## Chạy dự án

Nhạc chờ: `public/media/loading-music.mp4` là bản sao tệp nhạc được cung cấp. Khi bấm tạo ảnh, ứng dụng tự phát phần âm thanh, lặp ở mức âm lượng 35% trong lúc xử lý và dừng/đặt lại ngay khi có kết quả hoặc lỗi. Có nút tắt/phát nhạc trong lúc chờ; lựa chọn tắt được giữ trong phiên trang. Trình duyệt chặn tự phát có thể cần bấm **Phát nhạc chờ**. Nhạc tạm dừng khi ẩn trang và dừng khi rời trang; hàng đợi phát riêng cho từng ảnh, không cần API âm nhạc.

Chọn nghề bằng thẻ màu và biểu tượng: 6 gợi ý nhanh, cửa sổ khám phá đủ 34 nghề, tìm kiếm có/không dấu, lọc theo nhóm và nhập nghề riêng. Chọn nghề chỉ cập nhật cấu hình học sinh; chỉ bấm tạo ảnh mới gọi AI. Không có checkbox trên máy tính hoặc trang gửi ảnh từ điện thoại; mã giáo viên vẫn bắt buộc ở backend.

Cần Node.js 22.12+ và npm.

```powershell
npm install
Copy-Item .env.example .env # Chỉ khi chưa có .env; giữ nguyên khóa đang có.
npm run dev
```

Mở URL Vite in trong terminal (thường http://localhost:5173). Vite chuyển `/api` sang Express cổng 3001. `npm run build` rồi `npm start` phục vụ bản build từ backend. Camera trên điện thoại cần HTTPS (localhost được miễn); dùng chứng chỉ/tunnel HTTPS tin cậy khi truy cập qua mạng LAN. Nút tải ảnh vẫn hoạt động khi thiết bị không có camera hoặc từ chối quyền.

`npm install` tải model phát hiện khuôn mặt công khai về `public/vision/face_detector.tflite` và sao chép WASM từ dependency. Kiểm tra mờ/thiếu sáng và số khuôn mặt chạy trên thiết bị, chỉ cảnh báo; không tạo dữ liệu nhận dạng. Trình duyệt không gửi ảnh đến MediaPipe hoặc Google. Nếu thiếu model, chạy `npm run prepare:vision`.

## Chuyển ảnh từ điện thoại bằng QR

Dấu **×**, Escape hoặc bấm ra ngoài modal chỉ **ẩn khung QR**, không hủy phiên: máy tính tiếp tục kiểm tra và nhận ảnh vào đúng học sinh trong khi vẫn mở trang. Chọn **Tải ảnh lên → Tải lên từ điện thoại** lần nữa luôn tạo **phiên mới**, các mã cũ chưa dùng vẫn có hiệu lực trong thời hạn riêng. Nút **Đóng phiên nhận ảnh** chỉ hủy phiên của khung đang mở. Nhận ảnh từ phiên cũ không tự chuyển học sinh hoặc đóng khung QR mới đang xem. Mỗi phiên vẫn chỉ nhận một ảnh, tự xóa khi nhận thành công/hết hạn; xóa một học sinh sẽ hủy các QR gắn với em đó. Rời/tải lại trang hoặc khóa phiên giáo viên vẫn kết thúc các phiên nhận ảnh đang chờ. Giới hạn tối đa 3 phiên chờ cho mỗi phiên giáo viên được giữ nguyên.

Trên máy tính đang chiếu web: **Tải ảnh lên → Tải lên từ điện thoại**. Nếu chưa đăng nhập, nhập mã giáo viên. Mã QR được tạo ngay trong trình duyệt bằng thư viện `qrcode`, không dùng dịch vụ QR bên ngoài. Điện thoại quét QR để mở trang riêng, chọn **Chụp ảnh** hoặc **Chọn ảnh**, xem trước, sau đó bấm **Gửi lên máy tính**. Máy tính tự nhận ảnh vào đúng thẻ học sinh đã mở QR, giữ nghề đang chọn và cho phép cắt/xoay/phóng to như ảnh tải từ máy tính. Giáo viên chủ động bấm tạo ảnh; việc chuyển ảnh **không gọi WaveSpeed hoặc tính credit AI**. **Tải lên từ máy tính**, kéo thả và camera hiện tại vẫn hoạt động.

Mỗi QR nhận tối đa một ảnh JPG/PNG/WebP, giới hạn theo `MAX_IMAGE_SIZE` (mặc định 10 MB), hết hạn sau **5 phút** hoặc khi phiên giáo viên hết hạn nếu sớm hơn. Backend kiểm tra ảnh thật, xoay đúng chiều, bỏ metadata và chuẩn hóa tối đa 1536 px. Chỉ giữ ảnh tạm trong RAM; xóa sau khi máy tính nhận thành công, bấm **Đóng phiên nhận ảnh**, khóa phiên giáo viên hoặc hết hạn. Nếu yêu cầu dọn phiên bị mất mạng, timer phía server vẫn tự xóa khi hết hạn. Không lưu ảnh vào ổ đĩa, database hoặc web storage. Điện thoại chỉ có token gửi một ảnh riêng, đặt trong fragment `#` của URL (không truyền vào HTTP URL/referrer), không nhận mã/token giáo viên và không có quyền xem ảnh từ backend hay tạo ảnh AI. Người nhìn thấy QR có thể gửi một ảnh vào phiên đó, vì vậy bấm **Đóng phiên nhận ảnh** khi muốn hủy mã.

Luồng backend: giáo viên `POST /api/photo-transfers` tạo phiên; điện thoại `GET /api/photo-transfer-info` / `POST /api/photo-transfer-upload` với header `X-Photo-Transfer`; máy tính kiểm tra mỗi 1,5 giây bằng `GET /api/photo-transfers/:id`, nhận PNG qua `/:id/image`, rồi `POST /:id/close` để xóa. API tạo/nhận/xóa cần phiên giáo viên và kiểm tra đúng chủ phiên. Ảnh chỉ được trả cho máy tính, không có URL ảnh công khai. Giới hạn 3 QR/phiên giáo viên, 20 QR toàn tiến trình, một upload đang xử lý và tổng ảnh chờ tối đa 30 MB. Các yêu cầu tạo/gửi không tự retry; kiểm tra trạng thái và tải ảnh về máy tính có thể thử lại mà không gọi AI.

Không cần thêm biến môi trường. Deploy lại **cả Vercel và Render** để có giao diện và API mới; giữ `VITE_API_BASE_URL` và `ALLOWED_ORIGINS` như hướng dẫn bên dưới. Máy tính và điện thoại không cần chung Wi-Fi khi dùng bản HTTPS đã deploy, nhưng cả hai cần Internet. QR tạo từ `localhost` **không mở được trên điện thoại**; giao diện có nhắc trường hợp này. Khi thử local, dùng địa chỉ mạng/tunnel truy cập được từ điện thoại; camera trong trình duyệt cần HTTPS. Bộ nhớ chuyển ảnh chỉ nằm trong **một instance** backend; restart sẽ đóng QR, không khôi phục ảnh tạm. Kiểm thử browser dùng hai context độc lập và camera giả lập; vẫn cần thử quét QR/camera trên thiết bị thật sau deploy.

## Bật WaveSpeed AI


- **Standard Mode** (mặc định): FLUX.2 Pro Edit, `wavespeed-ai/flux-2-pro/edit`, khoảng 0,06 USD/ảnh. Gửi `{prompt,images,size:"1024*1024",enable_base64_output:true}`.
- **Fast Mode**: Qwen Image Edit 2511, `wavespeed-ai/qwen-image/edit-2511`, khoảng 0,02 USD/ảnh. Gửi `{prompt,images,size:"1024*1024",output_format:"png",enable_base64_output:true}`.

Nút chọn chế độ nhỏ nằm gần nút tạo ảnh; cấu hình riêng cho từng học sinh. Frontend chỉ gửi `mode=standard|fast`, backend whitelist model tại `server/image-modes.mjs`. Chỉ bấm tạo mới gọi AI; không tự đổi model khi lỗi. Quality Mode đã bỏ. Giá ước tính cấu hình bằng `AI_STANDARD_PRICE_USD=0.06` và `AI_FAST_PRICE_USD=0.02`; `AI_UNIT_PRICE_USD` cũ không còn áp dụng. Cần deploy lại Vercel và Render; API key giữ nguyên.

Tài liệu chính thức: [FLUX.2 Pro Edit](https://wavespeed.ai/docs/docs-api/wavespeed-ai/flux-2-pro/edit), [Qwen 2511](https://wavespeed.ai/docs/docs-api/wavespeed-ai/qwen-image/edit-2511).

Tạo tài khoản, nạp credit và lấy khóa ở [WaveSpeed AI](https://wavespeed.ai/accesskey). Điền **phía máy chủ** trong `.env`:

```dotenv
AI_PROVIDER=wavespeed
AI_MODEL=wavespeed-ai/flux-2-pro/edit
WAVESPEED_API_KEY=your-server-api-key
TEACHER_ACCESS_CODE=replace-with-your-private-teacher-code
AI_TIMEOUT=120000
MAX_IMAGE_SIZE=10485760
MAX_GENERATIONS_PER_DAY=100
AI_STANDARD_PRICE_USD=0.06
AI_QUALITY_PRICE_USD=0.0666
```

Khởi động lại backend sau khi đổi cấu hình. Không dùng biến `VITE_` cho khóa. Không cần Fal.ai hoặc Gemini, không có SDK Google tạo ảnh. Mặc định `AI_PROVIDER=mock`, kể cả khi đã điền key; chỉ bật dịch vụ thật khi chủ động đổi cấu hình. Mock dùng Sharp tạo PNG có nhãn **MOCK — ẢNH MÔ PHỎNG**, không đổi khuôn mặt/trang phục/bối cảnh và không gọi nhà cung cấp AI. Nó vẫn đi qua backend ứng dụng để kiểm tra toàn bộ luồng miễn phí.

Theo [tài liệu model chính thức](https://wavespeed.ai/docs/docs-api/wavespeed-ai/flux-2-pro/edit), giá tham khảo là **0,06 USD/ảnh**. `AI_STANDARD_PRICE_USD` cho phép cập nhật ước tính; không phải hóa đơn thực tế. Mỗi yêu cầu chỉ tạo một ảnh, không có LLM tạo prompt, không tự đổi model và không tự retry. Thời gian hiển thị được đo từ backend (gồm xử lý, tải ảnh, hàng đợi nhà cung cấp, nhận kết quả và dọn task), không giả phần trăm/thời gian hoàn thành. Mục tiêu 5–15 giây không được bảo đảm.

## Mã truy cập giáo viên

Đặt `TEACHER_ACCESS_CODE` trong `.env` khi chạy local, hoặc **Environment** của backend Render. Dùng mã riêng khó đoán từ **8–256 ký tự**, không có khoảng trắng đầu/cuối. Không dùng mã mẫu trong tài liệu. Biến này chỉ nằm ở server: **không thêm tiền tố `VITE_`, không đặt trên Vercel, không commit `.env`**. `render.yaml` đã khai báo biến dạng nhập riêng (`sync: false`). Khởi động/deploy lại backend sau khi đặt hoặc đổi mã.

Giáo viên bấm biểu tượng chìa khóa ở đầu trang hoặc bấm **Tạo ảnh / Tạo tất cả** để nhập mã. Nhập đúng mở quyền tạo ảnh trong tối đa **24 giờ**; bấm **Khóa lại** để thu hồi phiên ở backend và xóa token trong trình duyệt. Token ngẫu nhiên cùng thời hạn được giữ trong `sessionStorage` của tab để **tải lại trang không cần nhập lại mã**, không kéo dài thời hạn 24 giờ. Chỉ lưu token phiên, không lưu mã giáo viên hoặc ảnh học sinh; không dùng cookie/localStorage/URL. Khi mở lại trang, ứng dụng kiểm tra phiên với backend; token hết hạn, backend restart hoặc đổi mã sẽ yêu cầu đăng nhập lại. Nếu trình duyệt chặn storage, phiên vẫn dùng được trong bộ nhớ nhưng không giữ qua reload. Backend chỉ giữ hash token, không lưu ảnh kèm phiên. Ảnh và nghề đang chọn không mất khi nhập sai/hủy đăng nhập/hết phiên; tải lại trang vẫn xóa toàn bộ ảnh và kết quả học sinh.

Backend bắt buộc xác thực cho **cả WaveSpeed và Mock**. Thiếu cấu hình mã trả `503 TEACHER_ACCESS_NOT_CONFIGURED`; thiếu/giả/hết hạn phiên trả `401 TEACHER_AUTH_REQUIRED` trước khi nhận ảnh qua Multer hoặc gọi provider. `GET /api/ping` và `/api/health` vẫn công khai để cron/Render kiểm tra, không trả mã/token. Nhập sai 10 lần từ cùng IP trong 15 phút sẽ giới hạn đăng nhập mới từ IP đó (`429`, có `Retry-After`); các lần bị chặn không kéo dài thời gian chờ. Không còn ngưỡng 30 lần sai toàn backend: IP khác vẫn đăng nhập bình thường. Các phiên đã đăng nhập vẫn hoạt động. Người dùng chung IP Internet (ví dụ cùng Wi-Fi trường học) vẫn chia sẻ giới hạn IP; cơ chế này không phân biệt thiết bị trong cùng mạng. Có tối đa 256 phiên cùng lúc. Các giới hạn và phiên chỉ nằm trong bộ nhớ một tiến trình; restart/deploy thu hồi toàn bộ phiên và đặt lại bộ đếm. Khi chạy nhiều instance cần kho phiên/giới hạn dùng chung. Mã chung không phải tài khoản riêng: chỉ chia sẻ cho giáo viên; đổi mã và restart để thu hồi toàn bộ quyền đã cấp.

API xác thực: `POST /api/teacher/login` nhận JSON `{ "code": "..." }` trả `{token,expiresAt}`; `GET /api/teacher/session` kiểm tra phiên; `POST /api/teacher/logout` thu hồi phiên. Hai API sau, API tạo ảnh và polling cần header `Authorization: Bearer <token>`. Polling chỉ cho phép phiên đã tạo ảnh đó. CORS cho phép header Authorization với đúng frontend được cấu hình. Hết phiên/lỗi mạng không tự gửi lại yêu cầu tạo ảnh; nhập lại mã rồi chủ động bấm tạo khi cần.

IP đăng nhập được lấy qua `req.ip` với `trust proxy` có giới hạn: mặc định local là **0** hop (bỏ qua header chuyển tiếp), tự nhận **1** hop khi môi trường có `RENDER=true`. Blueprint cũng đặt `TRUST_PROXY_HOPS=1`. Backend tin proxy gần nhất và lấy IP từ phải sang trái, không lấy tùy ý IP đầu tiên trong `X-Forwarded-For`. Đây là cấu hình cho luồng Vercel gọi trực tiếp backend qua ingress Render; xem [Express behind proxies](https://expressjs.com/en/guide/behind-proxies/) và [các biến Render tự cấp](https://render.com/docs/environment-variables). Nếu hạ tầng khác hoặc thêm proxy, cần kiểm tra chuỗi proxy thực tế rồi cấu hình `TRUST_PROXY_HOPS` tương ứng; không bật trên server truy cập trực tiếp vì client có thể giả header. Không đặt `trust proxy=true`. Chỉ deploy lại backend để áp dụng thay đổi; frontend không cần đổi.

## Giao thức đã triển khai

Base URL cố định: `https://api.wavespeed.ai/api/v3`.

1. [Upload](https://wavespeed.ai/docs/upload-files-api): `POST /media/uploads` với `{filename,size,content_type}` và Bearer key. Nhận `data.upload.{method,url,headers}` và `data.download_url`.
2. `PUT` ảnh PNG đã bỏ EXIF tới URL ký sẵn với đúng header trả về; **không đính kèm API key**. Không ghi URL hoặc ảnh vào log.
3. Một lần `POST /wavespeed-ai/flux-2-pro/edit` với `{prompt,images:[download_url],size:"1024*1024",enable_base64_output:true}`. Ảnh tham chiếu chuẩn hóa tối đa 1536 px; prompt ưu tiên giữ nguyên mặt, tuổi, tóc và biểu cảm, đổi trang phục/phụ kiện/bối cảnh.
4. [Polling](https://wavespeed.ai/docs/get-result): `GET /predictions/{id}/result`, cách nhau tối thiểu 2 giây; trạng thái `completed` thành công; `failed`, `cancelled`, `timeout`, `deleted` kết thúc lỗi. Polling lỗi không gửi lại yêu cầu tạo ảnh.
5. Đọc `data.outputs[0]`, mặc định [base64 không có tiền tố](https://wavespeed.ai/docs/base64-output). Nếu nhà cung cấp trả URL, tải về từ backend, giới hạn dung lượng, từ chối mạng nội bộ và redirect. Trình duyệt chỉ nhận PNG cùng nguồn, không nhận URL tham chiếu/kết quả của nhà cung cấp.
6. Sau khi task kết thúc, gọi [POST /predictions/delete](https://wavespeed.ai/docs/delete-task) với `{ids:[id]}` một lần để yêu cầu xóa. Thất bại dọn task không làm mất ảnh đã tạo; đây không phải API hủy task đang chạy.

Lỗi khóa/quyền, hết credit, giới hạn lượt, timeout, upload, tạo ảnh thất bại hoặc kết quả hỏng được chuyển thành thông báo tiếng Việt không lộ phản hồi nhạy cảm. Timeout/mất mạng có thể xảy ra sau khi nhà cung cấp tiếp nhận và tính phí: kiểm tra lịch sử WaveSpeed trước khi tự bấm tạo lại. App không tự gửi lại. Chặn đồng thời ở giao diện và backend; token chống lặp giữ 24 giờ trong bộ nhớ, giới hạn ngày cũng trong bộ nhớ (đặt lại khi khởi động server). Khi triển khai nhiều instance, cần kho giới hạn/token/phiên dùng chung.

## Quyền riêng tư và độ giống khuôn mặt

Không còn checkbox xác nhận trước khi gửi/tạo ảnh. Giao diện vẫn nhắc chỉ sử dụng ảnh khi đã được phụ huynh/người giám hộ đồng ý; không gửi trường consent hoặc tự ghi nhận đã xác nhận. Ảnh chỉ được xử lý trong bộ nhớ, không lưu vào localStorage/sessionStorage, ổ đĩa hoặc cơ sở dữ liệu ứng dụng. Đổi ảnh/xóa học sinh sẽ bỏ kết quả cũ và thu hồi URL blob. Tải lại trang xóa ảnh và kết quả; phiên giáo viên còn hạn được giữ riêng trong sessionStorage. Camera dừng khi đóng, dùng ảnh hoặc rời trang. Tên nghề được giải quyết ở server và prompt không chứa tên học sinh. Không lưu embedding hay dùng ảnh để huấn luyện trong ứng dụng.

Với chế độ thật, **WaveSpeed nhận ảnh tham chiếu**. Theo [chính sách lưu giữ](https://wavespeed.ai/docs/data-retention-policy), media tạo ra có thể được giữ tối đa 7 ngày; một số metadata/log phục vụ thanh toán, bảo mật có thể được giữ lâu hơn. Việc yêu cầu xóa task không bảo đảm xóa ngay mọi bản sao/CDN hoặc ảnh upload. Không cam kết nhà cung cấp không lưu/không huấn luyện nếu chưa có thỏa thuận xác nhận; giáo viên cần xem chính sách trước khi xin đồng ý và sử dụng ảnh học sinh. Model chỉnh sửa có thể thay đổi nét mặt: không có bảo đảm giữ danh tính tuyệt đối, cần xem kết quả trước khi dùng.

## Deploy: Vercel (frontend) + Render (backend)

Repo: `https://github.com/ThePhapp/nghe-em-mo`. Hai dịch vụ dùng chung repo, Root Directory để `.`. Cấu hình đã có trong `vercel.json` và `render.yaml`; Node.js dùng nhánh 22.x. Không commit `.env` hoặc upload file này lên GitHub.

Luồng production: trình duyệt mở frontend Vercel → gọi trực tiếp backend Render qua HTTPS → backend gọi WaveSpeed. Ảnh upload tối đa 10 MB và thời gian đợi AI không đi qua Vercel Functions. Camera dùng HTTPS do nền tảng cấp.

### 1. Chuẩn bị mã trên GitHub

Commit thay đổi và đẩy nhánh triển khai lên repo. Vercel/Render chỉ nhìn thấy commit đã được push. Kiểm tra không có `.env` trong commit. Nếu chưa muốn công khai, dùng repo private và cấp quyền truy cập cho hai nền tảng.

### 2. Backend trên Render

Mở Render → **New → Blueprint**, chọn repo và nhánh có file `render.yaml`. Hoặc **New → Web Service**, runtime Node, Build Command `npm ci`, Start Command `npm start`, Health Check Path `/api/health`. Không chạy `npm run build` cho backend riêng. Chọn **Free** khi thử nghiệm; Blueprint mặc định dùng Free và không tạo database/disk.

Biến môi trường Render:

| Biến                      | Giá trị                                                             |
| ------------------------- | ------------------------------------------------------------------- |
| `NODE_ENV`                | `production`                                                        |
| `NODE_VERSION`            | `22`                                                                |
| `API_HOST`                | `0.0.0.0`                                                           |
| `AI_PROVIDER`             | `wavespeed` (`mock` nếu muốn kiểm thử không tính phí)               |
| `AI_MODEL`                | `wavespeed-ai/flux-2-pro/edit`                                      |
| `WAVESPEED_API_KEY`       | Khóa WaveSpeed thật, nhập tại Render                                |
| `TEACHER_ACCESS_CODE`     | Mã riêng cho giáo viên, 8–256 ký tự; chỉ đặt tại backend             |
| `ALLOWED_ORIGINS`         | URL frontend Vercel chính xác, ví dụ `https://ten-du-an.vercel.app` |
| `AI_TIMEOUT`              | `120000`                                                            |
| `MAX_IMAGE_SIZE`          | `10485760`                                                          |
| `MAX_GENERATIONS_PER_DAY` | `100`, có thể giảm khi thử                                          |
| `AI_STANDARD_PRICE_USD`       | `0.06`                                                              |

Render tự cấp `PORT`, backend ưu tiên biến này. Không đặt `API_PORT=3001` để ghi đè cổng nền tảng. Sau deploy, lấy URL backend do Render **thực sự cấp**, ví dụ `https://ten-backend.onrender.com`. Mở `<URL-backend>/api/health`: cần HTTP 200, `provider: "wavespeed"`, `isMock: false`, `ready: true`. `ready: true` chỉ chứng minh có cấu hình khóa, không xác nhận khóa còn hợp lệ hoặc còn credit.

Nếu chưa có URL frontend, có thể tạo project Vercel trước để lấy domain production rồi điền vào Render, hoặc bổ sung `ALLOWED_ORIGINS` sau đó. Các URL ví dụ ở đây chưa phải dịch vụ đã deploy.

### 3. Frontend trên Vercel

Vercel → **Add New → Project** → Import repo. Framework **Vite**, Install Command `npm ci`, Build Command `npm run build`, Output Directory `dist` (đã khai báo trong `vercel.json`). Chọn Node.js 22.x.

Chỉ cần biến môi trường này trên Vercel:

```dotenv
VITE_API_BASE_URL=https://URL-BACKEND-THAT.onrender.com
```

Thay URL ví dụ bằng URL backend Render thực tế. **Không thêm `/api`**, không dùng `localhost`, không đưa API key lên Vercel hoặc biến `VITE_*`. URL backend là thông tin công khai, không phải bí mật. Deploy lại sau mỗi lần đổi `VITE_API_BASE_URL` vì Vite gắn giá trị khi build.

### 4. Nối hai tên miền

Copy domain production Vercel thực tế vào `ALLOWED_ORIGINS` ở Render và khởi động/deploy lại backend. Giá trị chỉ chứa origin, không có đường dẫn hoặc ký tự `*`:

```dotenv
ALLOWED_ORIGINS=https://ten-du-an.vercel.app,https://ten-mien-rieng.vn
```

Nếu dùng Preview Deployment, thêm **đúng URL preview cần thử**, không mở toàn bộ `*.vercel.app`. Backend hỗ trợ preflight và cho frontend đọc `X-Generation-Metadata`, vì thế thời gian/chi phí vẫn hiển thị khi hai dịch vụ khác tên miền. Domain chưa được cho phép sẽ bị từ chối trước khi gửi ảnh tới WaveSpeed.

### 5. Kiểm tra sau deploy

Mở URL Vercel trên máy tính/điện thoại; thêm ảnh và chọn nghề không được gọi API tạo ảnh. Chủ động tạo một ảnh (tính phí nếu `wavespeed`), kiểm tra ảnh, thời gian, tải PNG/ZIP. Đổi ảnh phải bỏ kết quả cũ. Thử camera và đóng camera để xác nhận dừng luồng. Nếu muốn thử miễn phí toàn bộ luồng trước, tạm dùng `AI_PROVIDER=mock` ở Render rồi đổi lại `wavespeed`.

- Lỗi CORS/403: kiểm tra `ALLOWED_ORIGINS` trùng origin Vercel hiện tại, gồm đúng `https://` và tên miền preview/production.
- Gọi `/api` trên domain Vercel, trả HTML hoặc 404: thiếu/sai `VITE_API_BASE_URL`; sửa và redeploy frontend.
- Render không mở cổng: giữ host `0.0.0.0`, dùng `PORT` nền tảng và lệnh `npm start`.
- HTTP 401 từ WaveSpeed: thay khóa tại Render; không phải lỗi Vercel/CORS. `.env` trên máy không tự đồng bộ lên Render.
- Backend chưa phản hồi ngay: [Render Free có thể ngủ sau 15 phút không hoạt động và mất khoảng một phút để khởi động lại](https://render.com/docs/free). Chờ health hoạt động rồi thử; không bấm tạo liên tục. Ứng dụng không tự gửi lại yêu cầu tạo ảnh.

CORS không phải đăng nhập và không ngăn được script gọi trực tiếp API; backend kiểm tra phiên giáo viên riêng trước khi tạo ảnh. Giới hạn lượt/token/phiên hiện chỉ ở bộ nhớ một instance, đặt lại khi restart/deploy; dùng một instance khi thử nghiệm. Khi mở rộng cần bộ đếm và kho phiên dùng chung. Ảnh không được lưu vào disk/database ứng dụng; chính sách lưu giữ của WaveSpeed vẫn áp dụng.

Tài liệu nền tảng: [Render Web Services và PORT](https://render.com/docs/web-services), [Blueprint](https://render.com/docs/blueprint-spec), [Vite trên Vercel](https://vercel.com/docs/frameworks/frontend/vite), [biến môi trường Vite](https://vite.dev/guide/env-and-mode).

### Ping định kỳ bằng cron-job.org

Frontend có biểu tượng kết nối ở góc trên: đang kiểm tra / đã kết nối / mất kết nối. Bấm để kiểm tra lại. Trình duyệt gọi `/api/ping` qua `VITE_API_BASE_URL` ngay khi mở trang và mỗi 30 giây khi trang đang hiển thị, timeout 10 giây; tạm dừng kiểm tra định kỳ khi ẩn trang và kiểm tra lại khi quay về hoặc có mạng trở lại. Đây là trạng thái kết nối backend, không xác nhận API key/credit hoặc khả năng tạo ảnh của WaveSpeed. Kiểm tra không gửi ảnh và không gọi AI. Ping cho phép CORS công khai vì chỉ trả dữ liệu liveness; các API ảnh vẫn giới hạn origin như trước.

Backend có endpoint công khai **`GET /api/ping`**, trả HTTP 200 và JSON `{"ok":true,"status":"ok"}` với `Cache-Control: no-store`. Endpoint không gọi WaveSpeed, không cần API key, không tạo phiên ảnh hoặc sử dụng hạn mức tạo ảnh. `HEAD /api/ping` cũng được hỗ trợ. Cơ chế kiểm tra origin của các API ảnh vẫn giữ nguyên; cron gọi từ máy chủ nên không cần thêm cron-job.org vào `ALLOWED_ORIGINS`.

Sau khi push mã mới và deploy lại Render, vào [console.cron-job.org](https://console.cron-job.org/), tạo cronjob:

| Mục                      | Giá trị                                            |
| ------------------------ | -------------------------------------------------- |
| Tên                      | `Giữ backend Hóa thân Nghề nghiệp hoạt động`       |
| URL                      | `https://URL-BACKEND-THAT.onrender.com/api/ping`   |
| Phương thức              | `GET`                                              |
| Lịch chạy                | Mỗi 5 phút (`*/5 * * * *` nếu dùng biểu thức cron) |
| Header / body / xác thực | Không cần                                          |

Dùng **URL Render thực tế**, không dùng URL Vercel hoặc localhost. Mở URL ping để kiểm tra HTTP 200 trước, rồi dùng chức năng chạy thử của cron-job.org và bật lịch. Không dùng endpoint `/api/generate-career-image` cho cron. Giữ Health Check Path của Render là `/api/health`; ping chỉ phục vụ kiểm tra tiến trình còn phản hồi, không kiểm tra key/credit WaveSpeed.

Theo [Render Free](https://render.com/docs/free), request HTTP đến định kỳ giúp tránh ngủ do không có lưu lượng trong 15 phút. Lịch ping không bảo đảm hoạt động liên tục khi Render restart, hết hạn mức giờ hoặc cron lỗi; nếu máy chủ đã ngủ, lần đầu có thể cần khoảng một phút để khởi động. Đây là lịch gửi request từ dịch vụ bên ngoài, ứng dụng không tự cài cron hoặc chạy vòng lặp ping ngầm.

## Ba tài khoản và tự chuyển số dư

Điền khóa của **ba tài khoản riêng biệt** trên backend (`.env` khi chạy tại máy; Environment của Render khi deploy):

```dotenv
WAVESPEED_API_KEY= khoa_tai_khoan_1
WAVESPEED_API_KEY2= khoa_tai_khoan_2
WAVESPEED_API_KEY3= khoa_tai_khoan_3
WAVESPEED_INITIAL_BALANCE=0.577
WAVESPEED_INITIAL_BALANCE2=1
WAVESPEED_INITIAL_BALANCE3=1
WAVESPEED_CREDIT_THRESHOLD=0.1
```

Không thêm tiền tố `VITE_` cho các biến này. Khóa phụ có thể để trống; khóa trùng bị loại khỏi danh sách dự phòng. Nút đồng tiền nhỏ ở góc dưới mở bảng số dư, cần đăng nhập giáo viên. Nút cập nhật đối chiếu [API balance chính thức của WaveSpeed](https://wavespeed.ai/docs/check-balance); có khoảng cách tối thiểu 30 giây giữa các lần cập nhật thủ công. Frontend chỉ nhận số dư và số thứ tự tài khoản, không nhận khóa.

Trước mỗi lượt tạo, backend đọc số dư thật của các tài khoản đã cấu hình, chọn tài khoản hiện tại còn ít nhất 0,10 USD và đủ chi phí ảnh. Sau khi nhận PNG hợp lệ, trừ chi phí ước tính theo chế độ (`AI_STANDARD_PRICE_USD`, mặc định 0,06 USD; `AI_FAST_PRICE_USD`, mặc định 0,02 USD). Nếu còn **dưới 0,10 USD**, chuyển ngay sang tài khoản tiếp theo đủ tiền theo thứ tự 1 → 2 → 3 → 1. Đúng 0,10 USD vẫn dùng tiếp. Ví dụ 0,157 − 0,06 = 0,097 USD sẽ chuyển sang API 2. Nếu cả ba đều thấp hơn ngưỡng, báo hết hạn mức và không gửi yêu cầu tạo ảnh.

Mỗi lượt giữ nguyên một khóa cho upload, tạo ảnh, polling và dọn task. Không tạo yêu cầu trùng, không tự gửi lại khi lỗi. Lỗi hết credit/khóa sai loại tài khoản đó cho lượt tiếp theo; lượt đang lỗi vẫn báo lỗi để giáo viên quyết định tạo lại.

Trong bảng số dư, bấm **Chọn** để đổi API cho lượt tạo tiếp theo. Lựa chọn này áp dụng chung cho backend hiện tại và được giữ đến khi đổi tiếp, tự chuyển hoặc khởi động lại backend. API dưới ngưỡng 0,10 USD, chưa có key, key trùng hoặc key không hợp lệ hiển thị **Đã khóa**; backend cũng từ chối chọn qua `POST /api/credits/select` (JSON `{ "id": 1 }`, cần phiên giáo viên). Đúng 0,10 USD vẫn chọn được. Khi đang tạo ảnh hoặc đọc số dư từ nhà cung cấp, backend không cho đổi tài khoản. Chọn API không gọi tạo ảnh và không tốn credit. Nạp tiền rồi bấm **Cập nhật số dư thực** để mở lại tài khoản đủ tiền; cơ chế tự chuyển sau khi tạo vẫn hoạt động với API đã chọn thủ công.

Số dư sau khi trừ là **ước tính**, có ký hiệu `≈`; bảng phân biệt số dư đọc từ WaveSpeed và số dư ước tính. Khi không đọc được balance, dùng số đã biết hoặc cấu hình ban đầu và hiển thị cảnh báo. Sổ ước tính chỉ nằm trong RAM một backend, đặt lại sau restart; lần tạo tiếp theo lại đối chiếu balance thật. Không dùng nhiều instance nếu cần bộ đếm dùng chung. Mock không đọc balance bên ngoài và không trừ tiền. Thay đổi model không tạo ảnh hoặc trừ tiền.

- `server/credit-pool.mjs`: quản lý tài khoản, balance, khóa lượt tạo và ngưỡng chuyển.
- `src/components/CreditBalance.tsx`: nút số dư, bảng tài khoản và cập nhật sau lượt tạo.

## Các module

- `src/components/Camera.tsx`, `CropEditor.tsx`, `src/image.ts`: camera, cắt/xoay, xử lý ảnh trong trình duyệt.
- `src/services/image-quality.ts`: cảnh báo chất lượng/khuôn mặt chạy cục bộ.
- `shared/careers.json`: dữ liệu nghề dùng chung; `server/prompt-builder.mjs`: prompt tiếng Anh, không gọi LLM.
- `src/providers/ApiImageProvider.ts`: giao diện thống nhất `generateCareerImage(input,onProgress)`, ảnh đi qua server.
- `server/config.mjs`, `server/providers.mjs`: cấu hình và chọn Mock/WaveSpeed; thêm provider tại đây khi cần, không sửa UI.
- `server/wavespeed-service.mjs`: upload, edit, polling, nhận ảnh và yêu cầu dọn task.
- `server/generation-controller.mjs`, `image-processing.mjs`, `errors.mjs`: kiểm tra ảnh, trạng thái, chống trùng, giới hạn, đo thời gian/ước tính chi phí và xử lý lỗi.
- `src/App.tsx`: giữ bố cục và thao tác hiện tại, tải PNG/ZIP.
- `server/photo-transfer.mjs`, `src/components/PhoneReceiver.tsx`, `PhoneSender.tsx`: QR dùng một lần, gửi/nhận ảnh, giới hạn và dọn RAM sau 5 phút.
- `server/teacher-access.mjs`, `src/services/teacher-access.ts`, `src/components/TeacherAccess.tsx`: mã giáo viên, phiên có hạn, thu hồi và giới hạn đăng nhập sai.

## Kiểm tra

```powershell
npm test
npm run build
npm run test:e2e
```

Unit/integration test dùng HTTP giả lập, không gọi AI thật; kiểm tra đúng ticket, signed PUT, body model, polling, base64/URL, dọn task, lỗi, chống trùng và Mock PNG. Playwright kiểm tra desktop và viewport điện thoại, upload/camera giả lập/cắt/xoay, từng ảnh/hàng đợi, PNG/ZIP và lỗi. Kiểm thử giả lập không thay thế kiểm tra camera trên thiết bị vật lý. Chỉ kiểm chứng chất lượng ảnh thực tế sau khi điền khóa và chủ động tạo một ảnh có tính phí.
