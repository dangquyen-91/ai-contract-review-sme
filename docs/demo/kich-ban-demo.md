# Kịch bản demo LawScan

Bốn luồng chạy nối tiếp nhau quanh một câu chuyện: **Công ty TNHH Giải pháp Số Bình Minh** mới lập tài khoản, mời nhân viên, rà soát hợp đồng mua laptop; song song một người dùng cá nhân rà soát hợp đồng lao động của mình. Thời lượng khoảng 25–30 phút.

| Flow | Nội dung | Tài khoản chính | Thời lượng |
| --- | --- | --- | --- |
| 1 | Tạo tổ chức, mời thành viên | `founder`, `invitee` | 5 phút |
| 2 | Tải hợp đồng, AI rà soát, gửi chuyên gia | `user`, `invitee` (đã thành Staff), `expert` | 10–12 phút |
| 3 | Mua gói (Owner và User) | `founder` (Owner), `user` | 5 phút |
| 4 | Dashboard và báo cáo theo vai trò | tất cả | 5–7 phút |

---

## 1. Chuẩn bị (làm trước buổi demo ít nhất 1 ngày)

### 1.1. Khởi động hệ thống

```powershell
# backend
cd backend
docker compose up -d
npm run dev                 # API :4000; START_WORKERS=true để chạy luôn worker
# frontend (cửa sổ khác)
cd frontend
npm run dev                 # http://localhost:3000
```

Cần có: kết nối Gemini (`GEMINI_API_KEY`), Brevo (gửi lời mời), payOS (thanh toán), LibreOffice (đếm trang file Word) và MongoDB tương thích Atlas (tìm kiếm văn bản pháp luật). Kho pháp lý phải đã nạp nguồn, nếu không phần rủi ro sẽ thiếu căn cứ pháp luật.

### 1.2. Tạo tài khoản demo

```powershell
cd backend
$env:DEMO_SEED_PASSWORD = "<mật khẩu chung, tối thiểu 12 ký tự>"
npm run seed:demo
```

Script tạo 10 tài khoản đã xác minh email, đã qua onboarding và kiểm tra đăng nhập từng tài khoản. Chạy lại không đổi mật khẩu.

| Vai trò lúc seed | Email | Dùng ở | Ghi chú |
| --- | --- | --- | --- |
| Administrator | `admin@demo.lawscan.test` | Flow 4 | Dashboard toàn hệ thống, AI jobs, audit log |
| Manager | `manager@demo.lawscan.test` | Flow 4 | Kho pháp lý, tổ chức, thanh toán |
| Expert | `expert@demo.lawscan.test` | Flow 2, 4 | Nhận yêu cầu xác minh |
| User (cá nhân) | `user@demo.lawscan.test` | Flow 2, 3, 4 | Gói Personal Free: 3 lượt rà soát/tháng |
| User → **Owner** | `founder@demo.lawscan.test` | Flow 1, 3, 4 | Tạo tổ chức Bình Minh trong Flow 1 |
| User → **Staff** | `invitee@demo.lawscan.test` | Flow 1, 2, 4 | Được mời vào Bình Minh trong Flow 1 |
| User (dự phòng) | `founder2@demo.lawscan.test` | Tập dượt | Dùng để tập Flow 1 và Flow 2 |
| User (dự phòng) | `invitee2@demo.lawscan.test` | Tập dượt | Dùng để tập lời mời |
| Owner | `owner@demo.lawscan.test` | Dự phòng | Tổ chức **LawScan Demo**, chưa có gói |
| Staff | `staff@demo.lawscan.test` | Dự phòng | Thành viên LawScan Demo |

Mật khẩu: tất cả tài khoản dùng chung giá trị `DEMO_SEED_PASSWORD`. Không ghi mật khẩu vào tài liệu này.

**Ba điều cần biết trước khi tập dượt:**

1. **Gói dùng thử doanh nghiệp chỉ cấp một lần cho mỗi chủ tổ chức** (7 ngày, 5 lượt rà soát, 30 lượt chat, tối đa 3 thành viên). Tập Flow 1 bằng `founder2` + `invitee2`; để dành `founder` + `invitee` cho buổi demo thật.
2. **Personal Free có 3 lượt rà soát mỗi tháng.** Flow 2 tốn 2 lượt của `user`. Tập phần cá nhân bằng `founder2` khi chưa tạo tổ chức, hoặc dùng chế độ cá nhân của `founder2` sau khi tạo.
3. **Tổ chức LawScan Demo (`owner`/`staff`) chưa được xác thực**, nên chưa chạy được AI và chưa mua được gói. Cần cập nhật mã số thuế, gửi giấy phép và duyệt bằng `manager` trước. Chỉ dùng nó làm phương án dự phòng cho Flow 3 (Owner mua gói lần đầu).

### 1.3. Giảm giá gói cho buổi demo (tuỳ chọn, nên làm)

payOS là cổng thật: mua Business Starter tốn 499.000đ, Personal Pro tốn 99.000đ. Để quét QR với số tiền nhỏ, sửa giá trong DB demo (seed không ghi đè giá đã cấu hình):

```js
// mongosh vào DB demo
db.plans.updateOne({ code: 'business_starter' }, { $set: { price: 5000 } })
db.plans.updateOne({ code: 'personal_pro' },     { $set: { price: 2000 } })
// sau buổi demo trả lại:
db.plans.updateOne({ code: 'business_starter' }, { $set: { price: 499000 } })
db.plans.updateOne({ code: 'personal_pro' },     { $set: { price: 99000 } })
```

Không cần ngrok cho webhook: trang `/payment/result` tự đồng bộ trạng thái đơn với payOS khi quay về.

### 1.4. Checklist 30 phút trước giờ demo

- [ ] Đăng nhập thử `founder`, `invitee`, `user`, `expert`, `admin`, `manager`.
- [ ] `founder` và `invitee` vẫn là tài khoản cá nhân (chưa tạo hoặc tham gia tổ chức nào).
- [ ] Mở sẵn 3 cửa sổ trình duyệt (hoặc 3 profile ẩn danh) để không phải đăng xuất liên tục: **A** = `founder`, **B** = `invitee`, **C** = `user` / `expert`.
- [ ] Thư mục [mau-hop-dong/](mau-hop-dong/) để sẵn trên desktop.
- [ ] Điện thoại có app ngân hàng để quét QR payOS.
- [ ] Chuẩn bị sẵn 1 tài khoản đã rà soát xong (từ lần tập) để chuyển sang nếu AI chạy chậm.

---

## 2. Mẫu hợp đồng

Tất cả file nằm trong [docs/demo/mau-hop-dong/](mau-hop-dong/), có cả bản `.docx` và `.pdf`. Mẫu thường dài 1–3 trang (tốn **1 lượt rà soát**); mẫu dài có chữ `-dai-` trong tên, dài 9–11 trang (tốn **2–3 lượt**, mỗi lượt 5 trang), xem mục 2.3. Mọi tên người, công ty, số CCCD, số tài khoản trong mẫu đều là hư cấu.

```
mau-hop-dong/
├── user/    3 loại hợp đồng tài khoản cá nhân được rà soát × (chuẩn, lỗi) + 2 mẫu dài
├── staff/   4 loại hợp đồng tài khoản doanh nghiệp được rà soát × (chuẩn, lỗi) + 2 mẫu dài
└── chung/   tài liệu không phải hợp đồng
```

Hệ thống chỉ cho mỗi loại tài khoản rà soát một số loại hợp đồng nhất định. Đây là lý do mẫu được chia thành hai bộ:

| Loại hợp đồng | User (cá nhân) | Staff (doanh nghiệp) |
| --- | --- | --- |
| Lao động | ✅ chỉ vai Người lao động | ✅ |
| Bảo hiểm nhân thọ | ✅ | ❌ |
| Đặt cọc, mua bán nhà ở | ✅ | ❌ |
| Mua bán hàng hoá | ❌ | ✅ |
| Cung ứng dịch vụ | ❌ | ✅ |
| Thuê văn phòng, mặt bằng | ❌ | ✅ |

Kết quả AI có thể khác nhau giữa các lần chạy. Các danh sách lỗi dưới đây để người trình bày đối chiếu, không phải cam kết hệ thống phải bắt đủ từng lỗi.

### 2.1. Bộ mẫu User (`user/`)

Người trong hợp đồng là Trần Thị Mai (bản chuẩn) và Lê Hoàng Nam (bản lỗi).

| File | Loại / bên của mình | Bản chuẩn có gì |
| --- | --- | --- |
| `user-lao-dong-chuan` | Lao động / **Người lao động** | Thử việc 60 ngày, lương thử việc 90%, lương bằng VND trả ngày 05, 40 giờ/tuần, BHXH đủ, báo trước 30 ngày, hoà giải viên lao động |
| `user-bao-hiem-nhan-tho-chuan` | Bảo hiểm nhân thọ / **Bên mua bảo hiểm** | Số tiền bảo hiểm 500 triệu, cân nhắc 21 ngày, gia hạn đóng phí 60 ngày, loại trừ liệt kê cụ thể và có xác nhận đã giải thích, chi trả trong 15 ngày, có giá trị hoàn lại |
| `user-mua-ban-nha-o-chuan` | Mua bán nhà ở / **Bên mua** | Căn hộ có số Giấy chứng nhận, cam kết không thế chấp, cọc 10% phạt cọc cân bằng, giữ 20% đến khi sang tên, công chứng, biên bản bàn giao |

Lỗi cài sẵn trong bản lỗi:

**`user-lao-dong-loi`**: thử việc 90 ngày, lương thử việc 70% · lương 800 USD · trả lương "khi có đủ doanh thu" · khấu trừ 50% lương · "15.000.000 đồng (Mười hai triệu đồng)" · 72 giờ/tuần, làm thêm 80 giờ/tháng không trả lương · phép năm 6 ngày, Tết 3 ngày · không đóng BHXH · ký quỹ 10 triệu, giữ bản chính CCCD và bằng · phạt tiền đi muộn · làm không lương để trả chi phí đào tạo · cấm làm cho đối thủ 24 tháng không bù đắp · báo trước 90 ngày, công ty chấm dứt bất cứ lúc nào · dẫn chiếu Điều 15, Phụ lục 02 không có · "giải quyết tại trọng tài" · ngày ký còn để trống.

**`user-bao-hiem-nhan-tho-loi`**: không nêu người được bảo hiểm, người thụ hưởng · "1.000.000.000 đồng (Năm trăm triệu đồng)" · cam kết lãi đầu tư 12%/năm "trong mọi trường hợp" · doanh nghiệp tự tăng phí · gia hạn đóng phí 15 ngày (luật tối thiểu 60) · cân nhắc 7 ngày (luật tối thiểu 21) · loại trừ "theo quy định nội bộ" và không có xác nhận đã giải thích · hồ sơ "theo yêu cầu", nộp trong 30 ngày (luật tối thiểu 1 năm) · chi trả "trong thời gian hợp lý" · doanh nghiệp chấm dứt không hoàn phí, không có giá trị hoàn lại · Phụ lục 05 không có, điều khoản sửa đơn phương · doanh nghiệp tự quyết định tranh chấp · hiệu lực và ngày ký không rõ.

**`user-mua-ban-nha-o-loi`**: căn hộ "khoảng 70 m², theo hiện trạng" · không có Giấy chứng nhận · giá 150.000 USD, ghi "3.500.000.000 đồng (Ba tỷ sáu trăm triệu đồng)" · trả 100% trước khi bàn giao và sang tên · bên bán tự điều chỉnh giá · cọc 30%, chỉ bên mua mất cọc · bàn giao "khi thuận tiện", không có biên bản · thoả thuận không công chứng · không nêu ai làm thủ tục sang tên · bên mua tự lo nếu nhà đang thế chấp hoặc có tranh chấp · bên bán huỷ bất kỳ lúc nào · dẫn chiếu Điều 12, Phụ lục 02 không có · ngày ký để trống.

### 2.2. Bộ mẫu Staff (`staff/`)

Trong mọi mẫu, tổ chức của mình là **Công ty TNHH Giải pháp Số Bình Minh** (tổ chức tạo ở Flow 1). Mỗi mẫu dùng một vai khác nhau để cho thấy AI rà soát theo góc nhìn của bên mình.

| File | Loại / bên của mình | Bản chuẩn có gì |
| --- | --- | --- |
| `staff-mua-ban-hang-hoa-chuan` | Mua bán hàng hoá / **Bên mua** | 20 laptop đủ cấu hình, giá có VAT, tạm ứng 30% có bảo lãnh, bảo hành 24 tháng, phạt 8% cho cả hai bên, toà án TP.HCM |
| `staff-lao-dong-chuan` | Lao động / **Người sử dụng lao động** | Hợp đồng 36 tháng, thử việc 85%, khấu trừ ≤ 30%, BHXH đủ, bảo mật 24 tháng, mã nguồn thuộc công ty, hoà giải viên lao động |
| `staff-dich-vu-chuan` | Cung ứng dịch vụ / **Bên cung ứng** (Bình Minh làm app cho khách) | Phạm vi theo tài liệu đặc tả, tự nghiệm thu sau 7 ngày, thanh toán 30-40-30, chuyển sở hữu trí tuệ khi trả đủ tiền, trách nhiệm tối đa bằng giá trị hợp đồng, trọng tài VIAC |
| `staff-thue-van-phong-chuan` | Thuê văn phòng / **Bên thuê** | 180 m² có Giấy chứng nhận, mục đích văn phòng, giá cố định 24 tháng rồi tăng ≤ 5%, cọc 3 tháng được hoàn, bên cho thuê sửa kết cấu, phạt 8% cho cả hai bên |

Lỗi cài sẵn trong bản lỗi:

**`staff-mua-ban-hang-hoa-loi`**: "một lô máy tính… theo nhu cầu", chất lượng "theo tiêu chuẩn Bên A" · Phụ lục 03 không có · giá 25.000 USD, ghi "590.000.000 đồng", không rõ VAT · bên bán tự điều chỉnh giá · trả trước 80% không bảo lãnh, phần còn lại "trong thời gian hợp lý" · lãi chậm trả 3%/tháng (36%/năm) · giao "sớm nhất có thể", tự coi là đã nghiệm thu sau 24 giờ · bảo hành "theo chính sách", bên mua chịu phí · chỉ bên mua bị phạt 20% · dẫn chiếu Điều 14 không có · bảo mật một chiều · bất khả kháng chỉ có lợi cho bên bán · bên bán chấm dứt không hoàn tiền · trọng tài không nêu tên trung tâm.

**`staff-lao-dong-loi`** (rủi ro với công ty khi ký, vì điều khoản trái luật sẽ vô hiệu và công ty bị phạt): hợp đồng 48 tháng (luật tối đa 36) · thử việc 4 tháng, lương 60% · lương "theo thoả thuận tại từng thời điểm", trả chậm nhất cuối quý · giữ lại 40% lương · 12 giờ/ngày, làm thêm không giới hạn · phép năm 8 ngày · không đóng BHXH · giữ bản chính bằng đại học · phạt tiền 1 triệu/lần · báo trước 120 ngày, đòi bồi thường 6 tháng lương · chấm dứt khi không đạt doanh số 1 tháng · bảo mật không nêu phạm vi, thời hạn · **thiếu điều khoản sở hữu mã nguồn** · trọng tài thương mại cho tranh chấp lao động · Phụ lục 04 không có.

**`staff-dich-vu-loi`** (bất lợi cho Bình Minh với vai bên cung ứng): "mọi yêu cầu… kể cả phát sinh, không tính thêm phí", sửa không giới hạn · hoàn thành "sớm nhất", nghiệm thu "khi Bên A hài lòng" · "600.000.000 đồng (Sáu trăm sáu mươi triệu đồng)", không rõ VAT · trả 100% sau khi vận hành ổn định 6 tháng, khách được giữ lại 20% · sở hữu trí tuệ, kể cả thư viện có sẵn, chuyển ngay không cần trả tiền · bảo hành trọn đời miễn phí · phạt 2%/ngày không giới hạn, chỉ bên cung ứng bị phạt · bồi thường cả thiệt hại gián tiếp, không giới hạn · cấm làm cho khách bán lẻ khác 5 năm · khách chấm dứt không trả tiền phần đã làm, bên cung ứng không được chấm dứt · toà án do khách chọn · tự động gia hạn.

**`staff-thue-van-phong-loi`** (bất lợi cho Bình Minh với vai bên thuê): "một phần diện tích… theo hiện trạng", không có mục đích thuê · không có Giấy chứng nhận và tình trạng pháp lý · bắt đầu "khi Bên A thông báo", tự động gia hạn 24 tháng · giá bằng USD, bên cho thuê tăng giá bất kỳ lúc nào · trả trước 12 tháng · cọc 6 tháng không hoàn trả · lãi chậm trả 5%/tháng · bên thuê sửa cả kết cấu, thang máy · chỉ bên thuê bị phạt 50% · bên cho thuê chấm dứt với 7 ngày báo trước, không hoàn tiền; bên thuê không được chấm dứt · không có biên bản bàn giao · không nêu cho thuê lại · Phụ lục 03, Điều 10 không có · không có cách giải quyết tranh chấp · ngày ký để trống.

### 2.3. Mẫu dài (nhiều hơn 5 trang)

Dùng để cho thấy số lượt rà soát tính theo số trang (mỗi lượt 5 trang) và AI vẫn tìm ra lỗi nằm sâu trong văn bản dài, kể cả trong phụ lục. Số trang dưới đây đếm trên bản `.pdf`; bản `.docx` được đếm bằng LibreOffice nên cho cùng kết quả.

| File | Trang / lượt | Loại / bên của mình | Nội dung |
| --- | --- | --- | --- |
| `user/user-lao-dong-dai-loi` | 9 / 2 | Lao động / **Người lao động** (Lê Hoàng Nam) | 18 điều + Phụ lục 01 mô tả công việc, Phụ lục 02 chỉ tiêu doanh số |
| `user/user-mua-ban-nha-o-dai-chuan` | 9 / 2 | Mua bán nhà ở / **Bên mua** (Trần Thị Mai) | Mua căn hộ từ chủ đầu tư, 18 điều + 4 phụ lục (tiến độ thanh toán, vật liệu bàn giao, mặt bằng, nội quy) |
| `staff/staff-dich-vu-dai-chuan` | 9 / 2 | Cung ứng dịch vụ / **Bên cung ứng** (Bình Minh triển khai phần mềm quản lý kho) | 16 điều + 4 phụ lục (đặc tả, kế hoạch, mức dịch vụ, thành phần có sẵn) |
| `staff/staff-thue-van-phong-dai-loi` | 11 / 3 | Thuê văn phòng / **Bên thuê** (Bình Minh) | 23 điều + 3 phụ lục + mẫu biên bản giao chìa khoá |

Bản chuẩn có gì:

**`user-mua-ban-nha-o-dai-chuan`**: căn hộ 72,40 m² thông thuỷ có số quyết định dự án, giấy phép xây dựng, nghiệm thu, xác nhận đủ điều kiện bán và đã giải chấp · giá 3,62 tỷ cố định, VAT tách riêng, kinh phí bảo trì 2% không thuộc giá bán · thanh toán 30-30-35-5, chỉ trả tối đa 95% trước khi có Giấy chứng nhận · chủ đầu tư làm Giấy chứng nhận trong 50 ngày · chênh lệch diện tích trên 1% thì điều chỉnh giá, thiếu trên 5% được chấm dứt · phạt chậm bàn giao, quá 180 ngày được chấm dứt và hoàn tiền kèm lãi · bảo hành 60 tháng · phí quản lý không vượt mức trần của thành phố · phạt tối đa 8% cho cả hai bên · toà án nơi có căn hộ.

**`staff-dich-vu-dai-chuan`**: phạm vi theo tài liệu đặc tả, liệt kê rõ phần không bao gồm · quy trình yêu cầu thay đổi có đơn giá ngày công · tiến độ được kéo dài khi khách chậm cung cấp dữ liệu · tự nghiệm thu sau 10 ngày làm việc hoặc khi khách đưa vào dùng · thanh toán 25-25-30-20, chậm trả quá 30 ngày được tạm ngừng · sở hữu trí tuệ chuyển khi trả đủ tiền, giữ quyền với thành phần có sẵn · bảo hành 12 tháng, mức dịch vụ có trần giảm trừ 20% · bên xử lý dữ liệu cá nhân, báo sự cố trong 24 giờ, trả và xoá dữ liệu khi chấm dứt · phạt tối đa 8%, không bồi thường thiệt hại gián tiếp, trách nhiệm tối đa bằng giá trị hợp đồng · khách chấm dứt vì lý do thuận tiện phải trả phần việc đã làm · trọng tài VIAC.

Lỗi cài sẵn trong bản lỗi:

**`user-lao-dong-dai-loi`**: thử việc 180 ngày, lương thử việc 75% · "9.500.000 đồng (Chín triệu đồng)" · phụ cấp chỉ trả khi đạt 80% doanh số · công ty tự đổi chỉ tiêu, tỷ lệ thưởng không báo trước · lương trả ngày 20 của tháng thứ hai sau tháng làm việc · công ty tự quyết mức khấu trừ lương, trừ cả công nợ khách hàng · 10 giờ/ngày, 6 ngày/tuần, làm Chủ nhật và ngày lễ không trả thêm · làm thêm 60 giờ/tháng, trả 120% · phép năm 10 ngày, huỷ phép chưa dùng · đóng BHXH trên lương tối thiểu vùng, không đóng trong thử việc · bồi thường 100% tài sản kể cả do bất khả kháng · ký quỹ 15 triệu, giữ bản chính bằng và CCCD, trả muộn tới 6 tháng · cấm làm thêm ở bất kỳ đâu · bồi hoàn gấp 3 chi phí đào tạo, không lương khi đào tạo · phạt tiền, trừ 1 ngày lương khi đi muộn 10 phút · bồi thường toàn bộ thiệt hại do công ty tự xác định · kỷ luật không cần họp · báo trước 120 ngày và phải được duyệt; công ty chấm dứt không báo trước vì "không phù hợp văn hoá" · thanh toán khi nghỉ việc trong 60 ngày · bảo mật vô thời hạn, phạt cố định 100 triệu · cấm cạnh tranh 36 tháng toàn quốc không bù đắp, phạt 200 triệu · công ty sửa hợp đồng bằng thông báo · Hội đồng kỷ luật quyết định cuối cùng, cấm khởi kiện · dẫn chiếu Điều 25, Phụ lục 03 không có · người lao động không giữ bản hợp đồng · ngày ký để trống.

**`staff-thue-van-phong-dai-loi`** (bất lợi cho Bình Minh với vai bên thuê): diện tích "khoảng 250 m²" do bên cho thuê tự đo, Phụ lục 02 tính trên 240 m² · "250 m² x 18 USD = 4.000 USD" (đúng là 4.500) · mục đích thuê mở · không có giấy tờ pháp lý của toà nhà · tính tiền thuê từ ngày bên cho thuê báo sẵn sàng, không miễn tiền thuê để hoàn thiện · 5 năm, tự gia hạn 5 năm với giá do bên cho thuê quyết định · giá bằng USD, tăng 15%/năm và tăng thêm khi thị trường biến động · phí dịch vụ tự điều chỉnh · bên thuê chịu cả thuế của bên cho thuê · không có biên bản bàn giao hiện trạng, chậm bàn giao không bị phạt · cọc 6 tháng, hoàn sau 90 ngày, bên cho thuê tự quyết khoản khấu trừ · trả trước 6 tháng · lãi chậm trả 0,5%/ngày · chậm 5 ngày thì bị cắt điện, khoá cửa, giữ tài sản · bên cho thuê vào văn phòng bất kỳ lúc nào · cấm cho công ty con dùng chung · bên thuê sửa cả kết cấu, điều hoà trung tâm · bảo trì không giảm tiền thuê · bên thuê mua bảo hiểm cho cả toà nhà · bên cho thuê miễn trách nhiệm kể cả do lỗi bảo vệ · chỉ bên thuê bị phạt 30% giá trị hợp đồng · bên cho thuê chấm dứt với 15 ngày báo trước, giữ cọc; bên thuê không được chấm dứt · tự thu hồi mặt bằng, phạt 200%/ngày · bất khả kháng chỉ có lợi cho bên cho thuê, vẫn trả tiền khi toà nhà đóng cửa · thông báo một chiều · bảo mật cấm cả với kiểm toán, cơ quan nhà nước; bên cho thuê dùng tên, logo và chia sẻ dữ liệu camera, ra vào · bên cho thuê đổi chỗ đỗ xe bất kỳ lúc nào, không chịu trách nhiệm mất xe · buộc di dời trong 10 ngày, tự chịu chi phí · tranh chấp tại nơi bên cho thuê chọn · hiệu lực khi nhận cọc dù chưa ký · bên cho thuê giải thích và sửa hợp đồng bằng thông báo · dẫn chiếu Điều 25, Phụ lục 04 không có · người ký bên cho thuê không nêu giấy uỷ quyền · ngày ký để trống.

Gợi ý dùng trong demo: ở Flow 2, tải `user-lao-dong-dai-loi` thay cho `user-lao-dong-loi` để màn xác nhận loại hợp đồng hiện 9 trang và 2 lượt. Khi hạn mức còn ít hơn số lượt cần, màn rà soát cho chọn **Thanh toán riêng cho hợp đồng** cho phần còn thiếu (10.000đ mỗi lượt).

### 2.4. Các tình huống lỗi khi tải lên

| Tình huống | Cách làm | Hệ thống phản hồi |
| --- | --- | --- |
| Tài liệu không phải hợp đồng | Tải `chung/khong-phai-hop-dong-bien-ban-hop` | Phân loại "không phải hợp đồng", không cho rà soát; tự xoá sau 7 ngày |
| User tải hợp đồng của doanh nghiệp | `user` tải bất kỳ file nào trong `staff/`, trừ hợp đồng lao động | Báo tài khoản cá nhân không được rà soát loại này |
| Staff tải hợp đồng cá nhân | `invitee` tải `user-bao-hiem-nhan-tho-chuan` hoặc `user-mua-ban-nha-o-chuan` | Báo tài khoản doanh nghiệp không được rà soát loại này |
| User chọn sai vai trong hợp đồng lao động | `user` tải `staff-lao-dong-chuan`, chọn bên của mình là Người sử dụng lao động | Báo tài khoản cá nhân phải rà soát theo vai Người lao động |
| Tải trùng file | Tải lại đúng file đã tải trước đó | Báo trùng hợp đồng (`DUPLICATE_CONTRACT`), chỉ tới hợp đồng cũ |

---

## 3. Flow 1: Quản lý tổ chức

**Thông điệp:** một người dùng cá nhân tự tạo không gian doanh nghiệp và mời đồng nghiệp; khi Manager duyệt giấy phép kinh doanh, tổ chức nhận 7 ngày dùng thử.

| # | Cửa sổ / tài khoản | Thao tác | Kết quả mong đợi |
| --- | --- | --- | --- |
| 1.1 | A – `founder` | Đăng nhập tại `/login` | Vào không gian cá nhân |
| 1.2 | A | Hồ sơ (`/profile`) → **Tạo tổ chức của bạn** | Mở hộp thoại "Tạo tổ chức của bạn" |
| 1.3 | A | Nhập: Tên `Công ty TNHH Giải pháp Số Bình Minh`; MST `0312345673`; Ngành `Dịch vụ công nghệ thông tin`; Tỉnh `TP. Hồ Chí Minh`, chọn một phường, địa chỉ `25 Lý Tự Trọng` → Tạo | Founder thành **Owner**; menu có Thành viên, Gói dịch vụ, Báo cáo |
| 1.3a | A | **Quản trị** (`/settings`) → **Gửi giấy phép** (bỏ qua nếu đã chọn tệp ở bước 1.3) | Trạng thái **Chờ duyệt** |
| 1.3b | `manager` | **Tổ chức** (`/management/organizations`) → lọc **Chờ duyệt** → **Xem và duyệt** → **Duyệt** | Tổ chức **Đã xác thực**, bắt đầu 7 ngày dùng thử |
| 1.4 | A | Tải lại trang, mở **Gói dịch vụ** (`/subscription`) | Gói "Dùng thử doanh nghiệp": 7 ngày, 5 lượt rà soát, 30 chat, 3 thành viên |
| 1.5 | A | **Thành viên** (`/members`) → **Mời thành viên** → email `invitee@demo.lawscan.test`, vai trò Staff → **Gửi lời mời** | Lời mời hiện ở trạng thái chờ, hết hạn sau 7 ngày |
| 1.6 | B – `invitee` | Đăng nhập | Thấy lời mời tham gia Bình Minh (trang `/invitation` hoặc thông báo trong app) |
| 1.7 | B | **Chấp nhận lời mời** | Invitee thành **Staff** của Bình Minh, vào dashboard tổ chức |
| 1.8 | A | Tải lại `/members` | Danh sách có Owner và Staff; lời mời đã được chấp nhận |

**Ý nói thêm (nếu còn thời gian):**
- Owner chỉ mời được Staff; mỗi người chỉ thuộc một tổ chức; tài khoản nội bộ LawScan (expert, manager, admin) không tham gia tổ chức được.
- Staff vẫn chuyển sang **không gian cá nhân** được, và dữ liệu hai nơi tách riêng.
- Tình huống lỗi nhanh: mời lại `invitee` → hệ thống báo người này đã là thành viên.

---

## 4. Flow 2: Tải hợp đồng → AI rà soát → gửi chuyên gia

**Thông điệp:** cùng một quy trình cho cá nhân và doanh nghiệp, nhưng loại hợp đồng được phép và góc nhìn khác nhau; dữ liệu cá nhân được che trước khi gửi AI; khi cần, có chuyên gia pháp lý xác minh.

### 4.1. Nhánh User (cá nhân) – cửa sổ C, `user`

| # | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 2.1 | Đăng nhập `user` → **Tải hợp đồng** → chọn `user/user-lao-dong-loi.docx` | File tải lên, trạng thái "đang đọc file" rồi "đang phân loại" |
| 2.2 | Kiểm tra gợi ý phân loại → **Xác nhận loại hợp đồng**: Hợp đồng lao động, bên của mình = Người lao động | Hiện số trang (3) và số lượt sẽ dùng (1); hạn mức còn 3 lượt |
| 2.3 | **Bắt đầu rà soát** | Tiến trình 3 bước chạy trực tiếp: tách điều khoản → tóm tắt → phát hiện rủi ro (1–3 phút) |
| 2.4 | Trong lúc chờ, nói về che dữ liệu cá nhân: tên, CCCD, số điện thoại được thay bằng ký hiệu trước khi gửi AI | |
| 2.5 | Xem kết quả: mức rủi ro **Cao**, tóm tắt, điều khoản chính, danh sách rủi ro có trích dẫn điều luật | Chỉ 3–4 lỗi nổi bật: BHXH, giữ CCCD/ký quỹ, khấu trừ 50%, giờ làm 72 giờ/tuần |
| 2.6 | Hỏi trợ lý chat về hợp đồng: *"Công ty giữ CCCD bản chính của tôi có đúng luật không?"* | Câu trả lời có căn cứ pháp luật, thông tin cá nhân vẫn bị che |
| 2.7 | **Gửi chuyên gia kiểm tra** → nhập ghi chú *"Nhờ chuyên gia xác nhận điều 5 và điều 6"* → **Gửi yêu cầu** | Trạng thái "Chờ chuyên gia tiếp nhận" |
| 2.8 | (Tuỳ chọn, 1 phút) Tải `user/user-lao-dong-chuan.docx` và rà soát | Rủi ro thấp: so sánh hai kết quả |
| 2.9 | (Tuỳ chọn) Tải `staff/staff-mua-ban-hang-hoa-chuan.pdf` | Bị từ chối: tài khoản cá nhân không rà soát hợp đồng mua bán |

### 4.2. Nhánh Staff (tổ chức Bình Minh) – cửa sổ B, `invitee`

| # | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 2.10 | `invitee` (đang là Staff) → **Tải hợp đồng** → `staff/staff-mua-ban-hang-hoa-loi.docx` | Hợp đồng thuộc tổ chức, không thuộc cá nhân |
| 2.11 | Xác nhận loại: Mua bán hàng hoá, bên của mình = **Bên mua** → **Bắt đầu rà soát** | Dùng 1 trong 5 lượt dùng thử của tổ chức |
| 2.12 | Xem kết quả | Rủi ro **Cao**: phạt 20% một chiều, lãi 36%/năm, trả trước 80% không bảo lãnh, giá bằng USD |
| 2.13 | (Tuỳ chọn) Tải lại đúng file `staff-mua-ban-hang-hoa-loi` | Báo trùng hợp đồng, chỉ tới hợp đồng đã có |
| 2.14 | (Tuỳ chọn) Tải `chung/khong-phai-hop-dong-bien-ban-hop.docx` | Phân loại "không phải hợp đồng", không cho rà soát |
| 2.15 | **Gửi chuyên gia kiểm tra** trên kết quả `staff-mua-ban-hang-hoa-loi` | Trạng thái "Chờ chuyên gia tiếp nhận" |
| 2.16 | Cửa sổ A – `founder` (Owner) mở **Hợp đồng** | Owner thấy hợp đồng Staff vừa tải: dữ liệu chung trong tổ chức |

### 4.3. Phía chuyên gia (tuỳ chọn, nếu còn 3 phút) – cửa sổ C, `expert`

| # | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 2.17 | Đăng nhập `expert` → `/expert-verification` | Hàng đợi chung có 2 yêu cầu (User và Bình Minh) |
| 2.18 | Chọn yêu cầu của `user` → **Nhận xác minh** | Yêu cầu chuyển sang "đang xác minh" của expert này |
| 2.19 | Với từng rủi ro: **Xác nhận**, **Bác bỏ** hoặc **Điều chỉnh** (sửa mức độ, ghi lý do) | Mỗi rủi ro có kết luận của chuyên gia |
| 2.20 | **Hoàn tất kiểm tra** | `user` thấy nhãn "Đã xác minh" trên kết quả |

Có thể chọn **Trả lại yêu cầu** kèm lý do để minh hoạ việc người dùng gửi lại.

---

## 5. Flow 3: Mua gói dịch vụ

**Thông điệp:** giá do server tính; hệ thống tự quyết định đây là mua mới, gia hạn hay nâng cấp; chỉ xác nhận của payOS mới kích hoạt gói.

### 5.1. Owner mua gói cho tổ chức – cửa sổ A, `founder`

| # | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 3.1 | `/subscription`: chỉ ra hạn mức dùng thử đã dùng ở Flow 2 (ví dụ 1/5 lượt rà soát) | |
| 3.2 | Mở `/pricing` → chọn **Business Starter** | Trang xác nhận hiện hành động "Mua gói" và số tiền server báo |
| 3.3 | Thanh toán → chuyển sang payOS → quét QR bằng app ngân hàng | Thanh toán thành công trên payOS |
| 3.4 | Quay về `/payment/result` | Trang tự đồng bộ: "Thanh toán đã nhận"; gói Business Starter: 200 lượt rà soát, 500 chat, 5 thành viên |
| 3.5 | Quay lại `/subscription` | Gói mới đang hoạt động, có lịch sử thanh toán; hiện thêm các gói mua thêm lượt (chỉ có với gói trả phí) |

**Ý nói thêm:** nâng cấp lên Business Pro sau đó chỉ trả phần chênh lệch sau khi trừ thời gian chưa dùng; gia hạn chỉ mở trong 7 ngày cuối kỳ hoặc 3 ngày ân hạn; hạ gói được lên lịch cho kỳ sau.

### 5.2. User mua gói cá nhân – cửa sổ C, `user`

| # | Thao tác | Kết quả mong đợi |
| --- | --- | --- |
| 3.6 | `/subscription`: Personal Free còn 1–2 lượt rà soát | |
| 3.7 | `/pricing` → **Personal Pro** → thanh toán qua payOS | Personal Pro: 30 lượt rà soát, 200 chat, 30 lượt soạn thảo AI |
| 3.8 | Quay về trang kết quả | Gói được kích hoạt |

**Cách khác cho User:** khi hết lượt của gói Free, màn hình rà soát cho chọn **Thanh toán riêng cho hợp đồng** (10.000đ cho mỗi 5 trang, kèm 20 câu chat về hợp đồng đó) đặt cạnh lựa chọn mua Personal Pro.

**Phương án dự phòng:** payOS lỗi hoặc không có mạng → dùng `owner@demo.lawscan.test` (tổ chức LawScan Demo chưa có gói) để chỉ phần báo giá và trang xác nhận, dừng ở bước QR.

---

## 6. Flow 4: Dashboard và báo cáo

**Thông điệp:** mỗi vai trò thấy đúng phạm vi dữ liệu của mình; phạm vi luôn do server quyết định theo phiên đăng nhập.

| # | Tài khoản | Trang | Điểm cần chỉ |
| --- | --- | --- | --- |
| 4.1 | `founder` (Owner) | `/dashboard` | Hợp đồng của tổ chức, rủi ro, hạn mức gói vừa mua; đổi kỳ tuần/tháng/quý/năm |
| 4.2 | `founder` | `/reports` | So sánh kỳ trước, phân bố rủi ro; **Xuất Excel** (3 sheet Tổng quan, Xu hướng, Chi tiết) và CSV |
| 4.3 | `invitee` (Staff) | `/dashboard`, `/reports` | Xem thống kê công việc tổ chức nhưng **không có nút xuất** |
| 4.4 | `user` | `/dashboard`, `/reports` | Hoạt động và hạn mức cá nhân, hợp đồng gần đây; xuất CSV/Excel |
| 4.5 | `expert` | `/expert-verification/overview`, `/reports` | Hàng đợi chung, việc đang làm, thời gian xác minh trung bình |
| 4.6 | `manager` | `/management`, `/management/reports` | Kho pháp lý: nguồn còn hiệu lực, tình trạng nạp; danh sách tổ chức; thanh toán |
| 4.7 | `admin` | `/admin`, `/admin/reports` | Tổng tổ chức, tài khoản, hiệu suất AI, doanh thu vừa nhận ở Flow 3, top không gian |
| 4.8 | `admin` | `/admin/ai-jobs`, `/admin/audit-log` | Các lượt AI vừa chạy trong Flow 2; nhật ký thao tác (tạo tổ chức, mời, thanh toán) |

Số liệu ở Flow 4 lấy từ chính các thao tác của Flow 1–3, nên đi đúng thứ tự thì mọi biểu đồ đều có dữ liệu.

---

## 7. Xử lý sự cố khi đang demo

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
| --- | --- | --- |
| Gửi lời mời báo lỗi gửi email | Brevo từ chối địa chỉ `.test` hoặc chưa cấu hình | Dùng một địa chỉ Gmail thật (dạng `ten+invitee@gmail.com`) đã đăng ký sẵn làm invitee |
| Tạo tổ chức xong nhưng không có dùng thử | Manager chưa duyệt giấy phép, hoặc chủ tài khoản đã dùng thử trước đó (lúc tập dượt) | Chuyển sang `founder2`; hoặc demo Flow 3 trước rồi mới rà soát |
| "Hiện chưa có chuyên gia LawScan nhận xác minh" | Không có tài khoản expert đang hoạt động | Chạy lại `npm run seed:demo` |
| Rà soát đứng ở một bước quá 3 phút | Worker không chạy, Redis tắt hoặc Gemini chậm | Kiểm tra `START_WORKERS` / `npm run dev:worker`; mở kết quả đã chuẩn bị từ lần tập |
| Không thể rà soát vì hết lượt | Đã dùng hết lượt trong lúc tập | Mua Personal Pro / Business Starter (giá demo), hoặc dùng tài khoản dự phòng |
| Không đếm được số trang file Word | Thiếu LibreOffice trên máy chạy backend | Dùng bản `.pdf` của cùng mẫu |
| Rủi ro không có căn cứ pháp luật | Kho pháp lý chưa nạp hoặc MongoDB không hỗ trợ tìm kiếm | Đăng nhập `manager` → nạp nguồn pháp luật trước buổi demo |
