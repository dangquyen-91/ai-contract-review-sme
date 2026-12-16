# Mua, gia hạn, nâng cấp và hạ gói

Mỗi tài khoản có **một kỳ gói đang dùng và một ngày hết hạn**. payOS thanh toán bằng QR từng lần nên không tự trừ tiền; ứng dụng nhắc gia hạn thay cho việc tự động thu.

Server quyết định loại thanh toán và số tiền qua `GET /organizations/:id/subscription/quote?planCode=…` (`action`, `needsSchedule`, `listPrice`, `credit`, `amount`, `blockReason`). `POST /organizations/:id/payments` tính lại cùng báo giá; nếu `action` client gửi khác thì trả `PLAN_QUOTE_CHANGED`.

| Thao tác | Quy tắc |
|---|---|
| **Mua** | Khi chưa có gói trả phí còn hạn. Kỳ dài một tháng kể từ lúc thanh toán được xác nhận. Tổ chức phải được Manager duyệt giấy phép kinh doanh trước (`ORGANIZATION_NOT_VERIFIED`); gia hạn và nâng cấp gói đang dùng không cần. |
| **Gia hạn** | Chỉ trong **7 ngày cuối kỳ** hoặc **3 ngày sau khi hết hạn** (ân hạn), và chỉ trả trước **một** kỳ (`RENEWAL_NOT_OPEN`, `ALREADY_RENEWED`). Kỳ mới nối đúng ngày hết hạn; nếu thanh toán sau ngày đó thì bắt đầu từ lúc xác nhận. |
| **Nâng cấp** | Hiệu lực ngay, kỳ mới dài một tháng. Giá = giá gói mới − giá trị phần chưa dùng của gói hiện tại, tính theo thời gian còn lại và số tiền thực trả, cộng toàn bộ kỳ đã gia hạn trước (`credit`); tối thiểu 2.000đ. Các kỳ cũ bị thay thế; lượt mua thêm chưa dùng chuyển sang kỳ mới. Số tiền được chốt lúc báo giá (`Payment.quotedAt`) và kiểm tra lại khi quyết toán. |
| **Hạ gói** | Chỉ chọn gói cho kỳ tới (`POST …/subscription/downgrade`), hủy được trước khi thanh toán. Khi gia hạn, kỳ tới được thanh toán theo gói đã chọn; không còn đơn "thanh toán kỳ hạ gói" riêng (`downgrade` được giữ như bí danh của `renew`). Hạ về Free thì không cần trả: hết kỳ là chuyển về Free. Lịch chưa thanh toán tự hết hiệu lực sau 3 ngày ân hạn. |

`GET /organizations/:id/subscription` trả `renewal` (`status`: `none`, `not_open`, `open`, `grace`, `renewed`; `planCode` của kỳ tới; `dueAt`, `opensAt`, `graceUntil`; `payable`). Trang gói dịch vụ hiển thị một nút "Gia hạn" theo trạng thái này; banner nhắc gia hạn hiện trên dashboard của Owner và tài khoản cá nhân khi đang `open` hoặc `grace`.

Kỳ đã trả trước khi áp dụng quy tắc này (có thể nhiều kỳ chồng nhau) vẫn được giữ nguyên; khi nâng cấp, tất cả đều được tính vào `credit`.

## Manager thêm gói và ngừng bán gói

Danh mục gói không còn cố định trong code: ngoài 4 gói mặc định (seed lúc khởi động), Manager thêm gói trả phí mới tại `/management/plans` (`POST /plan-catalog/plans`) và ngừng bán hoặc mở bán lại một gói (`PATCH /plan-catalog/plans/:code/status`). Mọi thao tác được ghi nhật ký quản trị (`plan.create`, `plan.deactivate`, `plan.activate`).

- **Mã gói** do Manager tự đặt: 3–40 ký tự, bắt đầu bằng chữ thường, chỉ gồm chữ thường không dấu, số và dấu gạch dưới; không trùng mã đã có và không dùng `business_trial`. Mã không sửa được sau khi tạo.
- **Giá**: gói mới phải là gói trả phí, tối thiểu 2.000đ. Hai gói cùng loại tài khoản (cá nhân hoặc doanh nghiệp) **không được trùng giá**, vì nâng hay hạ gói được xác định theo giá; quy tắc này thay cho thứ tự gói cố định trước đây và cũng áp dụng khi sửa gói.
- **Tên gói** không trùng gói khác (không phân biệt hoa thường). Gói cá nhân có đúng 1 thành viên và ít nhất 1 lượt soạn hợp đồng.
- **Ngừng bán** thay cho xóa, vì kỳ gói và đơn thanh toán cũ vẫn tham chiếu mã gói. Gói ngừng bán bị ẩn khỏi `/plans`, không mua, gia hạn hay chọn để hạ gói được (`PLAN_NOT_AVAILABLE`); tài khoản đang dùng giữ gói đến hết kỳ đã trả và `renewal.offSale = true` nhắc họ chọn gói khác. Lịch hạ gói đã đặt trước khi ngừng bán vẫn được thanh toán như lần gia hạn.
- Không ngừng bán được gói `personal_free`, gói trả phí cuối cùng đang bán của một loại tài khoản (`LAST_PLAN_ON_SALE`), hay gói đang có đơn thanh toán chưa hoàn tất (`PLAN_PAYMENT_IN_PROGRESS`).

## Dùng thử cho tổ chức

- Khi Manager duyệt giấy phép kinh doanh **lần đầu**, tổ chức nhận một kỳ **dùng thử 7 ngày** với **5 lượt rà soát, 30 lượt chat, 5 lượt soạn**, giới hạn 3 thành viên (gói `business_trial`, giá 0, không có trong danh mục `/plans`).
- Thời hạn và hạn mức dùng thử là chính sách cố định trong code (`BUSINESS_TRIAL_PLAN`, `BUSINESS_TRIAL_DAYS`), Manager không chỉnh trong danh mục gói.
- Mỗi tài khoản owner chỉ nhận **một lần** (khóa kỳ `trial:<userId>`): xóa tổ chức rồi tạo lại không được dùng thử thêm. Tổ chức đã từng mua gói không nhận dùng thử khi được duyệt. Kỳ dùng thử cấp lúc tạo tổ chức theo quy tắc cũ được tính lại 7 ngày từ ngày duyệt, giữ nguyên số lượt đã dùng.
- Gói trả phí luôn được ưu tiên: mua gói trong lúc dùng thử thì gói mới có hiệu lực ngay. Không mua thêm lượt và không gia hạn được kỳ dùng thử.
- `GET /organizations/:id/subscription` trả `trial: { endsAt, endingSoon }` khi đang dùng thử; trong 3 ngày cuối dashboard nhắc Owner chọn gói. Hết hạn thì trạng thái về `unsubscribed` và AI yêu cầu gói (`AI_PLAN_REQUIRED`).

- Mỗi mã số thuế chỉ thuộc một tổ chức, kiểm tra khi tạo và khi đổi mã (`TAX_CODE_TAKEN`); chi nhánh có mã 13 số được tính là tổ chức riêng. Mã phải đúng chữ số kiểm tra. Manager thu hồi được mã bị đăng ký mạo danh (`POST /organizations/:id/tax-code/release`): tổ chức mất xác thực, chủ tổ chức không đăng ký lại mã đó được (`TAX_CODE_BLOCKED`).
- Tổ chức chưa xác thực (hoặc bị thu hồi, hoặc đổi tên/mã số thuế) không dùng được AI (`ORGANIZATION_NOT_VERIFIED`, `verificationRequired: true`); thời gian dùng thử vẫn trôi trong lúc chờ duyệt lại. Gói trả phí còn hạn không bị ảnh hưởng.

## Rà soát dùng lẫn lượt gói và phần trả thêm

Khi lượt gói không đủ cho một hợp đồng (tài khoản cá nhân), báo giá tính `planUnits` (lượt gói còn lại sẽ dùng), `paidUnits` (lượt đã trả trước cho hợp đồng) và `shortfallUnits`; chỉ thu `shortfallUnits × đơn giá`. Lần rà soát giữ cả hai nguồn (`UsageRun.planUnits` cùng `chargedToContract`); thành công thì trừ cả hai, lỗi/hủy/hết thời gian thì hoàn cả hai. Nếu lượt gói bị dùng ở nơi khác trước khi rà soát, báo giá cho trả thêm phần thiếu mới thay vì bị kẹt.
