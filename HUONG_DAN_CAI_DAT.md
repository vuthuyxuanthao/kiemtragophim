# Hướng Dẫn Cài Đặt & Sử Dụng Phần Mềm Kiểm Tra Kỹ Năng Gõ Bàn Phím

Trang web mô phỏng phần mềm kiểm tra kỹ năng gõ bàn phím 10 ngón (**học sinh gõ không dấu qua 2 phần thi, gõ sai khóa màu đỏ ngay & phải gõ lại đúng mới đi tiếp, vẫn tính 1 lỗi sai**), lưu bảng điểm vào **Google Sheets** và lưu ảnh chụp **Kết quả thực hành của học sinh (PNG)** vào **Google Drive** của Giáo viên.

---

## 1. Cấu trúc Bài kiểm tra 2 Phần & Quy tắc chấm điểm

1. **Cấu trúc bài kiểm tra gồm 2 phần liên tiếp:**
   - **Phần 1 — Gõ chính xác các ký tự hàng phím (Giáo viên tự chọn bật/tắt linh hoạt):**
     - Có thể chọn **Chỉ Hàng phím cơ sở**, **Chỉ Hàng phím trên**, **Chỉ Hàng phím dưới**, hoặc kết hợp cả 2–3 hàng:
       - *Hàng phím cơ sở* (`asdf jkl; ...`)
       - *Hàng phím trên* (`qwer uiop ...`)
       - *Hàng phím dưới* (`zxcv m,./ ...`)
   - **Phần 2 — Hoàn thành bài gõ ngắn (Không dấu):**
     - Học sinh gõ đoạn văn bản ngắn không dấu do Giáo viên thiết lập (nếu Giáo viên dán văn bản Tiếng Việt có dấu, hệ thống tự động chuyển thành chữ không dấu). Khoảng cách (Space) được hiển thị trống hoàn toàn, không có dấu chấm hay ký hiệu gây nhầm lẫn.

2. **Cơ chế khóa lỗi màu đỏ & bắt buộc gõ đúng mới đi tiếp:**
   - Khi học sinh gõ sai một phím bất kỳ, ký tự đó **lập tức bị khóa màu đỏ ngay** và con trỏ đứng yên tại chỗ.
   - Học sinh **bắt buộc phải gõ lại đúng phím đó** mới chuyển qua ký tự kế tiếp.
   - Ký tự đã bị khóa đỏ **vẫn giữ màu đỏ và tính đúng 1 lỗi sai** (dù học sinh bấm nhầm nhiều lần tại cùng vị trí đó cũng chỉ tính 1 lỗi cho ký tự đó).

3. **Quy tắc chấm điểm (Làm tròn xuống bậc 0.5 điểm):**
   - **Không miễn phạt lỗi:** Mọi ký tự gõ sai lúc nộp bài hoặc ký tự bỏ trống chưa gõ hết bài đều bị trừ **`0.1` điểm / ký tự**.
   - **Điều kiện đạt điểm tối đa (`5.0` điểm):** Chỉ đạt trọn vẹn **`5.0` điểm** khi **0 lỗi sai** và **hoàn thành 100% đề bài**.
   - **Làm tròn xuống theo bậc `0.5`:** Điểm sau khi trừ lỗi được làm tròn **xuống** theo bậc `0.5` (ví dụ: `1` lỗi trừ `0.1đ` → `4.9đ` → **`4.5đ`**; `5` lỗi trừ `0.5đ` → `4.5đ` → **`4.5đ`**; `6` lỗi trừ `0.6đ` → `4.4đ` → **`4.0đ`**).
   - **Điểm sàn tối thiểu `1.5` điểm:** Nếu học sinh có tham gia gõ bài (**gõ được ít nhất `30%` số ký tự đề bài**) nhưng sai nhiều, giữ mức **điểm sàn tối thiểu `1.5` điểm**. Nếu gõ dưới `30%` đề sẽ không được hưởng điểm sàn.
   - **Tốc độ gõ (`WPM`):** Chỉ hiển thị để tham khảo, hoàn toàn không dùng để trừ điểm.

4. **Hai chế độ Ôn tập & Kiểm tra (Kiểm soát phòng thi theo từng lớp):**
   - **Chế độ Ôn tập (`Tự luyện`):** Học sinh tự chọn hàng phím luyện tập (`Cơ sở`, `Trên`, `Dưới`, `Cả 3`) và bài gõ ngắn từ thư viện mẫu, dùng được nút **🔄 Làm lại** ngay lập tức không giới hạn lượt, xem **Thống kê phím hay gõ sai nhất** kèm ngón tay phụ trách, và **không ghi điểm lên Google Drive**.
   - **Chế độ Kiểm tra (`Thi thật`):** Mặc định phòng thi đang khóa; chỉ khi Giáo viên bật **"Bật chế độ Kiểm tra (Mở phòng thi theo lớp)"** và tick chọn đúng **Lớp được phép vào Kiểm tra** tại **Tab 1. Thiết lập Đề**, học sinh của lớp đó mới chọn được tên và vào thi. Các lớp khác sẽ bị khóa (`🔒`), không thể chọn tên dự thi.
   - Giáo viên cũng có thể bật hoặc tắt mục **"Cho phép Học sinh sử dụng chế độ Ôn tập"** bất kỳ lúc nào (tắt khi bước vào giờ Kiểm tra chính thức để học sinh chỉ thấy luồng Kiểm tra).

---

## 2. Hướng dẫn kết nối Google Drive & Google Sheets của Giáo viên (Chỉ làm 1 lần - 2 phút)

1. Đăng nhập tài khoản Google của Giáo viên, truy cập **[https://sheets.new](https://sheets.new)** để tạo một bảng tính Google Sheets mới và đặt tên (ví dụ: `QuanLyThiGoBanPhim`).
2. Trên thanh menu của Google Sheets, bấm **Tiện ích mở rộng (Extensions)** → **Apps Script**.
3. Xóa toàn bộ đoạn mã mặc định trong cửa sổ Apps Script.
4. Mở file `google-apps-script/Code.gs` (hoặc đăng nhập **Giao diện Giáo viên** trên web → thẻ **4. Kết nối Google Drive & Cài đặt** → bấm **"Sao chép toàn bộ mã Code.gs"**), dán vào khung soạn thảo Apps Script và nhấn **Ctrl + S** để lưu.
5. Bấm nút **Triển khai (Deploy)** màu xanh ở góc trên bên phải → chọn **Tùy chọn triển khai mới (New deployment)**:
   - Bấm biểu tượng bánh răng ⚙️ bên cạnh "Chọn loại" → chọn **Ứng dụng web (Web app)**.
   - **Thực thi dưới dạng (Execute as):** Chọn **Tôi (Me)**.
   - **Ai có quyền truy cập (Who has access):** Chọn **Bất kỳ ai (Anyone)**.
6. Bấm **Triển khai (Deploy)** → **Cấp quyền truy cập (Authorize access)** → Chọn tài khoản Gmail của Giáo viên → **Nâng cao (Advanced)** → **Đi tới dự án...** → **Cho phép (Allow)**.
7. Sao chép **URL ứng dụng web** (có dạng `https://script.google.com/macros/s/AKfycb.../exec`).

> **Lưu ý khi cập nhật mã `Code.gs` mới trên Apps Script đã tạo trước đó:**
> Dán đè toàn bộ mã mới, nhấn **Ctrl + S**, rồi vào **Triển khai (Deploy)** → **Quản lý các tùy chọn triển khai (Manage deployments)** → Bấm biểu tượng bút chì ✏️ → Chọn **Phiên bản mới (New version)** → **Triển khai**. Link `/exec` giữ nguyên, điểm và danh sách lớp cũ không bị mất.
> Nếu quên bước này, trang Giáo viên sẽ hiện cảnh báo "Mã Code.gs đang chạy trên Google là bản cũ" và học sinh chưa vào thi được.

---

## 3. Cấu trúc 2 trang tách biệt (Học sinh & Giáo viên) và Cách triển khai

Phần mềm được tách làm **2 trang độc lập hoàn toàn**:
- **`index.html` (hoặc link gốc `/` trên GitHub Pages):** Giao diện thuần túy **dành cho Học sinh** (chỉ có Ôn tập & Kiểm tra, hoàn toàn không hiển thị nút hay chức năng Giáo viên).
- **`giaovien.html` (`/giaovien.html` trên GitHub Pages):** Cổng **Quản trị dành riêng cho Giáo viên** (đăng nhập bằng mật khẩu, mặc định lần đầu: `123456`).

### Cách triển khai lên GitHub Pages, Netlify hoặc phòng máy:
1. **GitHub Pages / Netlify (khuyên dùng nối trực tiếp từ GitHub):**
   - Đẩy đầy đủ mã nguồn lên GitHub Repository (gồm `index.html`, `giaovien.html`, `css/`, `js/`, `google-apps-script/`).
   - **Nếu dùng GitHub Pages:** Bật **Settings → Pages** → chọn nhánh `main`.
   - **Nếu dùng Netlify:** Vào **Add new site → Import an existing project → GitHub** (để **Build command** trống, **Publish directory** là `.` hoặc để mặc định); hoặc kéo thả cả thư mục dự án vào Netlify Drop. Khi cập nhật code lên GitHub, Netlify sẽ tự động cập nhật theo.
2. **Link truy cập sau khi đưa lên Netlify / GitHub Pages:**
   - **Học sinh:** Dùng link gốc (ví dụ `https://ten-trang.netlify.app/` hoặc `https://ten-tai-khoan.github.io/ten-repo/`).
   - **Giáo viên:** Thêm `/giaovien.html` (trên Netlify hỗ trợ cả `/giaovien` nếu bật Pretty URLs), ví dụ `https://ten-trang.netlify.app/giaovien.html`.
3. **Chia sẻ cho nhiều Giáo viên khác trong tổ dùng chung 1 trang web nhưng lưu về Google Drive riêng:**
   - Giáo viên trong tổ mở trang `.../giaovien.html` → bấm mục **"☁️ Giáo viên khác trong tổ? Bấm để dùng Google Drive riêng"** ngay tại màn hình đăng nhập (hoặc vào **Tab 4. Kết nối Google Drive & Chia sẻ**) → dán URL Web App Apps Script (`/exec`) của mình.
   - Sau đó sao chép **"Link trang Học sinh"** (có đuôi `?drive=...`) trong **Tab 4** để gửi cho học sinh lớp mình; kết quả và ảnh chụp của học sinh sẽ lưu về đúng Google Drive của Giáo viên đó.

---

## 4. Tổ chức thi cho phòng máy 40 học sinh

### Trước ngày thi
1. Cập nhật `Code.gs` theo mục 2 và đưa toàn bộ thư mục web mới lên GitHub/Netlify.
2. Trang Giáo viên → **Tab 2**: tạo lớp, bấm **Dán danh sách từ Excel/Word**, rồi **Lưu danh sách**. Hai em trùng họ tên được tự thêm số, ví dụ `Nguyễn Gia Bảo (2)`; nhớ dặn em nào chọn tên nào.
   - Sửa tên lớp: chọn lớp → **✏️ Đổi tên lớp** → nhập tên mới → **Lưu tên mới**. Điểm và thư mục ảnh đi theo tên mới (ảnh đã lưu trước đó vẫn mang tên lớp cũ trong tên file). Nên đổi khi không có em nào đang thi.
3. **Tab 1**: soạn đề, đặt thời gian, rồi **Lưu thiết lập**.
4. Thi thử trên 2–3 máy với một lớp tên `Thử`: nộp bài, mở thư mục Drive xem có ảnh chưa. Xong thì xóa lớp `Thử` và kết quả của lớp đó.

### Trong giờ thi
1. **Tab 1**: bật **chế độ Kiểm tra**, tick đúng lớp, tắt **Ôn tập**, rồi **Lưu thiết lập**.
2. Cả lớp mở link trang Học sinh, chọn lớp, chọn tên, bấm **Bắt đầu thi**.
3. Làm xong, điểm được ghi trước, ảnh lên Drive sau. Khi 40 máy nộp cùng lúc, Google phải xử lý lần lượt nên có thể mất vài phút. Máy nào phải chờ sẽ **tự gửi lại**, học sinh không cần bấm gì.
4. **Chỉ tắt máy khi màn hình báo "✅ Đã lưu điểm và ảnh..."**

### Khi gặp sự cố
| Tình huống | Cách xử lý |
| --- | --- |
| Máy treo, lỡ tắt trang hoặc F5 giữa chừng | Mở lại trang trên **đúng máy đó**, chọn **Làm tiếp**. Bài và thời gian còn lại được giữ nguyên (trong 3 giờ). |
| Mất mạng lúc nộp | Để nguyên trang web. Có mạng lại là bài tự gửi. Nếu lỡ tắt máy, mở lại trang trên đúng máy đó. |
| Phòng máy có phần mềm đóng băng ổ đĩa (Deep Freeze...) | **Không khởi động lại máy** khi bài chưa gửi xong, vì khởi động lại sẽ xóa bài đang cất trên máy. |
| Có điểm nhưng thiếu ảnh | **Tab 3** → bấm **Bổ sung ... ảnh còn thiếu lên Drive**. |
| Cần cho một em thi lại | **Tab 3** → **Cho thi lại** (ảnh cũ được chuyển vào thùng rác Drive). |

### Ảnh minh chứng nằm ở đâu?
Google Drive của Giáo viên → thư mục **Ket Qua Thuc Hanh Go Ban Phim** → **Lop_...** → mỗi em một file, ví dụ `KetQuaThucHanh_4_1_Nguyen_Gia_Bao_4_5d_20261228_150355.png`. Ảnh ở chế độ riêng tư, chỉ tài khoản của Giáo viên mở được; muốn gửi cho người khác thì chia sẻ thư mục trên Drive.

---

## 5. Đề riêng cho học sinh hòa nhập (thi cùng lúc với lớp)

1. **Tab 1** → khung tím **ĐỀ HÒA NHẬP**: chọn hàng phím, bài gõ ngắn, thời gian và mức trừ điểm riêng → **Lưu thiết lập**.
2. **Tab 2** → ở dòng của em đó, đổi cột **Loại đề** thành **Đề hòa nhập** → **Lưu danh sách**.
3. Vào giờ thi, em chọn tên như các bạn và tự động nhận đề riêng. Màn hình của em **không hiện chữ "hòa nhập"**.
4. Bảng điểm, file Excel và tên file ảnh (`..._HoaNhap.png`) có đánh dấu để Giáo viên phân biệt. Điểm tối đa dùng chung với đề của lớp.

> **Lưu ý khi soạn đề ngắn:** mỗi ký tự bỏ trống chỉ bị trừ theo mức đã đặt, nên đề quá ngắn thì em không gõ gì vẫn có điểm. Khung ĐỀ HÒA NHẬP có dòng báo trước số điểm này để Thầy/Cô chỉnh mức trừ.

Hiện có một đề hòa nhập dùng chung cho mọi em được đánh dấu.
