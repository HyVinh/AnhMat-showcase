<p align="center"><img src="docs/logo.png" alt="Ánh Mắt" width="420"></p>

# Ánh Mắt: trợ lý thị giác tiếng Việt cho người khiếm thị

Ánh Mắt là ứng dụng web dùng camera điện thoại và giọng nói để giúp người mù và người có thị lực thấp **đọc sách, đọc tiền, nhận cảnh báo vật cản và tìm ghế trống**. Ảnh camera được xử lý ngay trên điện thoại để đảm bảo riêng tư dành cho người sử dụng. Sau khi tài nguyên của một chức năng đã được tải, chức năng đó dùng được kể cả khi offline.

**[Dùng thử](https://anhmat.anhmat.workers.dev)** (nên mở bằng điện thoại) · **[Bản thảo bài viết, PDF](docs/anhmat-ban-thao.pdf)**

**Mục lục:** [Bài toán](#bài-toán) · [Chức năng](#bốn-chức-năng) · [Kiến trúc](#kiến-trúc) · [Đọc sách](#đọc-sách-tiếng-việt) · [Phát hiện đối tượng](#phát-hiện-đối-tượng) · [Giọng nói](#tổng-hợp-giọng-nói-trên-máy) · [Kết quả](#kết-quả-đo) · [Giới hạn](#giới-hạn) · [Mã mẫu](#mã-mẫu-trong-repo)

## Bài toán

Điều tra người khuyết tật 2023 ghi nhận 1,14% người từ 16 tuổi trở lên tại Việt Nam có khuyết tật về nhìn. Cũng theo báo cáo này, chỉ 33,6% người khuyết tật truy cập Internet, so với 83,7% ở người không khuyết tật. Bên cạnh đó, cá nhân mình cũng đã tiếp xúc với nhiều người khiếm thị và nhận thấy rằng việc không thể nhìn thấy ánh sáng không đồng nghĩa với việc họ không thể tiếp tục sống, họ vẫn nỗ lực rất nhiều để trải qua mọi thứ nên ứng dụng này là chút sức mình có thể dành cho những mảnh đời khó khăn ấy.

Dự án đặt ra ba yêu cầu: dùng tiếng Việt, miễn phí và chạy được khi không có mạng ổn định. Người dùng không nhìn thấy khung ngắm, nên ứng dụng còn phải tự hướng dẫn căn máy, tự chụp và biết từ chối ảnh không đủ rõ.

## Bốn chức năng

| Chức năng | Cách hoạt động |
|---|---|
| **Đọc sách** | Hướng dẫn ngắm và tự chụp, làm thẳng trang, khử bóng, nhận dạng chữ, sửa dấu rồi đọc theo câu. Có xử lý trang nhiều cột và bảng |
| **Đọc tiền** | Nhận chín mệnh giá từ 1.000 đến 500.000 đồng, chỉ đọc khi kết quả lặp lại qua nhiều khung |
| **Cảnh báo vật cản** | Báo vật gần nhất ở thẳng phía trước kèm khoảng cách ước lượng |
| **Tìm ghế trống** | Phân biệt ghế trống, có người, có đồ và ghế dài còn chỗ, kèm vị trí |

## Kiến trúc

```mermaid
flowchart LR
  A[Camera] --> B[Bộ điều phối]
  B --> C[Đọc sách]
  B --> D[Đọc tiền]
  B --> E[Vật cản]
  B --> F[Tìm ghế]
  C --> G[Tesseract.js và ONNX Runtime Web]
  D --> G
  E --> G
  F --> G
  G --> H[Lọc và ổn định kết quả]
  H --> I[Giọng nói tiếng Việt]
  J[(Service worker và Cache Storage)] --> G
```

**Công nghệ:** JavaScript, WebAssembly, ONNX Runtime Web, Tesseract.js, YOLOv8n và YOLO11n, UVDoc, Service Worker, Web Speech API; Python và Google Colab cho phần huấn luyện.

Thiết kế:

1. Mọi inferences trên ảnh camera chạy tại máy, nên đều chọn các model YOLO nano và lượng tử hoá để nhẹ nhất có thể.
2. Mỗi thao tác có thông báo tiếng Việt; giao diện ít nút và có nhãn cho trình đọc màn hình.
3. Model chỉ được nạp theo chức năng và được giải phóng khi rời chức năng.
4. Kết quả chỉ được đọc khi qua ngưỡng tin cậy, điều kiện hình học và đủ số khung ổn định.

## Đọc sách tiếng Việt

Đây là phần được đầu tư sâu nhất và cũng là phần khó nhất khi mà phải tự nhận diện được khung chữ và tự động chụp và tự phát giọng nói để người mù ít phải tự tay thao tác nhất có thể.

```mermaid
flowchart LR
  A[Căn khung, tự chụp] --> B[Tìm trang] --> C[Làm thẳng<br/>UVDoc] --> D[Khử bóng] --> E[OCR<br/>Tesseract] --> F[Xếp thứ tự đọc] --> G[Sửa dấu] --> H[Tách câu, đọc]
```

**Khử bóng.** Chia ảnh cho độ sáng trung bình quanh điểm ảnh sẽ làm mờ chữ ở ranh giới bóng. Ứng dụng ước lượng nền giấy bằng phép đóng hình thái học: phép này xoá nét chữ nhưng vẫn bám theo biến thiên ánh sáng.

**Tách trang đối diện.** Với sách mở, khe trắng giữa hai trang được tìm bằng quy hoạch động trên mặt nạ mực, tương tự seam carving.

**Xếp thứ tự đọc.** Văn bản hành chính, báo nhiều cột và bảng giá không thể đọc theo từng dòng ngang. Module dựa trên ý tưởng XY-Cut++, bổ sung luật nhận bảng, biểu mẫu và rãnh giữa hai trang sách. Mã nằm ở [`src/ocr_layout.js`](src/ocr_layout.js).

**Sửa dấu theo ngữ cảnh.** Tesseract có thể đọc sai dấu với độ tin cậy 93–96%, nên không thể lọc lỗi chỉ bằng ngưỡng. Bộ sửa kết hợp:

- mô hình bigram âm tiết Kneser–Ney gồm 10.085 âm tiết và 1.828.161 bigram, nén còn 2,73 MB;
- chi phí lỗi **có hướng**: OCR hay làm rơi dấu hơn là tự thêm dấu, nên hai chiều có chi phí khác nhau;
- thuật toán Viterbi để chọn chuỗi tốt nhất, luôn giữ chữ gốc làm một ứng viên.

## Phát hiện đối tượng

**Đọc tiền.** YOLOv8n được huấn luyện ở ảnh 416 × 416 trên sáu bộ dữ liệu tiền Việt Nam. Hộp nhận dạng được lọc theo độ tin cậy, tỷ lệ cạnh và diện tích.

**Tìm ghế.** Luật hình học dùng vị trí hông, tỷ lệ cao/rộng và phần giao để phân biệt người ngồi với người đứng trước ghế. Kết quả được bỏ phiếu qua tối đa bảy khung và nghiêng về phía an toàn: từ một phần ba số phiếu báo có người hoặc có đồ thì ghế không được báo là trống. Mã nằm ở [`src/seat_logic.js`](src/seat_logic.js).

**Vật cản.** Trình duyệt không truy cập được LiDAR, nên khoảng cách được ước lượng bằng mô hình camera lỗ kim. Vật cao vượt khung như cây và trụ điện được tính theo điểm chân chạm đất. Cách báo vật gần nhất tham khảo chế độ Base của InSight.

COCO không có lớp cây và trụ điện, hai vật cản thường gặp trên vỉa hè Việt Nam. Tôi huấn luyện thêm YOLO11n từ bốn bộ dữ liệu công khai, với 5.566 ảnh huấn luyện và nhãn được bổ sung bằng quy trình thầy–trò.

## Tổng hợp giọng nói trên máy

VieNeu-TTS v3 Nano được lượng tử hoá int8 còn 71,75 MB và chạy trong Web Worker. Chỉ dùng classifier-free guidance ở nửa số bước đầu giúp giảm 34% thời gian tổng hợp, đổi lại CER khi nhận dạng lại tăng từ 0,42% lên 1,18%.

## Kết quả đo

| Hạng mục | Kết quả | Điều kiện đo |
|---|---|---|
| OCR trên ảnh thật | CER 2,5%, WER 5,4% | 43 ảnh khung camera: sách, thơ, bảng, giấy tờ; đo ngày 19/11/2026 |
| OCR dưới bóng nửa trang | CER 43,8% → 1,1% | Một ảnh 12 MP có bóng giả lập |
| OCR dưới bóng chéo | CER 39,9% → 0,8% | Một ảnh 12 MP có bóng giả lập |
| Sửa dấu | Lỗi token 3,65% → 0,51% | 1.500 đoạn báo có nhiễu dấu giả lập |
| Sửa nhầm trên văn bản sạch | 0,10% token | Cùng tập báo |
| Phát hiện trụ điện | mAP@0,5 = 0,971 | 473 ảnh, 541 hộp kiểm tra |

CER và WER là tỷ lệ lỗi ký tự và lỗi từ, càng thấp càng tốt. Bộ 43 ảnh cũng được dùng trong quá trình phát triển, nên đây chưa phải kết quả trên tập kiểm tra độc lập. Dòng OCR trên ảnh thật được đo sau khi viết bản thảo; các dòng còn lại có trong bản thảo.

## Giới hạn

- Ứng dụng **chưa được đánh giá chính thức với người khiếm thị**.
- Ánh Mắt là công cụ bổ trợ, không thay thế gậy dò đường. Không có cảnh báo không có nghĩa là đường đi an toàn.
- Khoảng cách vật cản chỉ là ước lượng và phụ thuộc góc cầm điện thoại.

## Mã mẫu trong repo

```text
src/ocr_layout.js         Xếp thứ tự đọc: nhiều cột, bảng, biểu mẫu, sách mở
src/seat_logic.js         Luật ghế trống và bộ ổn định qua nhiều khung
test/                     Test cho hai module
docs/anhmat-ban-thao.pdf  Bản thảo bài viết
```

Cần Node.js bản LTS, không cần cài thêm gói nào:

```bash
npm test
```

## Về bản thảo

[Bản thảo PDF](docs/anhmat-ban-thao.pdf) Các bạn có thể tham khảo bản thảo kỹ thuật tại đây. Sẽ còn nhiều thay đổi và mình sẽ update thêm

## Bản quyền

© 2026 Hàng Hỷ Vinh. Bảo lưu mọi quyền. Nội dung repo được công khai để xem và đánh giá; vui lòng liên hệ trước khi sao chép hoặc sử dụng lại. Các thư viện, model và dữ liệu bên thứ ba được nhắc đến thuộc giấy phép riêng của chúng.
