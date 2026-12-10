# Soạn hợp đồng trực tiếp trên mẫu

## Manager quản lý mẫu

Manager vào **Mẫu hợp đồng** tại `/management/contract-templates` để tạo mẫu từ một trong sáu loại được hỗ trợ, chỉnh tên, mô tả, căn cứ luật, ô điền và điều khoản. Một loại có thể có nhiều mẫu. Phạm vi vẫn là bốn loại doanh nghiệp và ba loại cá nhân (cùng dùng loại lao động).

- Mẫu nền trong code khởi tạo danh mục DB lần đầu. Sau đó danh mục tạo hợp đồng đọc bản đã phát hành trong `ManagedTemplate`; khởi động lại không ghi đè bản Manager sửa hoặc khôi phục mẫu đã ngừng.
- **Lưu nháp** giữ bản sửa riêng, không đổi nội dung đang cung cấp cho người dùng. **Phát hành** tăng số phiên bản và ghi bản chụp vào `publishedJson` của chính `ManagedTemplate`; không lưu lịch sử các bản đã phát hành trước.
- Các ô nền bắt buộc, kiểu dữ liệu và giá trị nghiệp vụ được bảo vệ. Ô bổ sung phải được chèn vào điều khoản. Giá trị mặc định và cấu trúc hiển thị được kiểm tra trước khi lưu/phát hành.
- Các thao tác sửa, phát hành, ngừng, xóa đều kiểm tra `revision`, tránh ghi đè thay đổi từ phiên làm việc khác. Khi xung đột có thể tải lại mẫu để lấy bản mới.
- Chỉ mẫu chưa từng phát hành mới được xóa. Mẫu đã phát hành có thể ngừng sử dụng hoặc phát hành lại thành phiên bản mới. Hợp đồng đã tạo giữ nguyên bản chụp mẫu, kể cả khi mẫu nguồn đã ngừng.
- API Manager: `/api/v1/contract-templates` (GET/POST), `/:id` (GET/PATCH/DELETE), `/:id/publish` và `/:id/retire` (POST). Backend và proxy frontend đều chỉ cho vai trò `manager`; frontend chặn yêu cầu thay đổi từ origin khác.
- Khi tạo hợp đồng, frontend gửi thêm `templateId` để chọn đúng mẫu trong cùng loại. Client cũ không gửi ID dùng mẫu nền của loại đó, nhưng vẫn bị chặn nếu mẫu nền đã ngừng sử dụng.

Kiểm thử: backend `tests/managedTemplates.test.js`; frontend `node --test scripts/managed-templates.test.mjs`; kiểm tra giao diện `node scripts/contract-drafts-browser-check.mjs --managed-templates` sau khi build backend/frontend. Các kiểm thử dùng DB và dữ liệu tạm, không gọi AI hoặc thanh toán thật.

Phạm vi mẫu hiện hành: doanh nghiệp có Lao động, Dịch vụ, Mua bán hàng hóa, Thuê văn phòng/mặt bằng; cá nhân có Lao động (người lao động), Đặt cọc/mua bán nhà ở, Bảo hiểm nhân thọ. Mẫu thuê nhà cũ chỉ giữ để đọc, sửa và xuất bản nháp đã lưu, không tạo mới trong danh mục này.

Mẫu lao động phiên bản 5 giữ bố cục tham khảo với 12 điều khoản, bổ sung các thông tin bắt buộc và điều chỉnh nội dung chuyển việc, nghỉ phép, đào tạo, chấm dứt, bảo mật theo căn cứ được rà soát. Không còn mặc định cấm cạnh tranh hai năm hoặc bồi thường sáu tháng lương. Người lao động cá nhân phải nhập riêng thông tin người sử dụng lao động.

Các mẫu dùng bản chụp cấu trúc khi tạo: nâng phiên bản không ghi đè nội dung hoặc trạng thái bản nháp đã lưu. **Dùng mẫu mới** tạo bản khác, mang theo thông tin tương thích, không mang theo phần sửa câu chữ. Khi sao chép mẫu nhà ở v1, mô tả giai đoạn cũ được giữ trong điều kiện giao dịch; người dùng phải kiểm tra lựa chọn giai đoạn mới.

## Phiên bản và kiểm tra trước khi hoàn tất

| Mẫu | Phiên bản | Nội dung chính |
| --- | --- | --- |
| Lao động | 5 | Quyền và nghĩa vụ, giờ làm/nghỉ, bảo hiểm, đào tạo và chấm dứt |
| Mua bán hàng hóa | 4 | 15 điều, phụ lục hàng hóa, lãi/phạt riêng, quyền khiếu nại và chuyển rủi ro |
| Dịch vụ | 3 | Nghiệm thu, thay đổi phạm vi, quyền sở hữu trí tuệ, dữ liệu và quyết toán |
| Thuê văn phòng/mặt bằng | 2 | Quyền cho thuê, công năng, an toàn, sửa chữa và hoàn cọc |
| Đặt cọc/mua bán nhà ở | 2 | Chọn giai đoạn đặt cọc/mua bán; điều kiện giao dịch và thủ tục chuyển quyền |
| Bảo hiểm nhân thọ | 2 | Tài liệu sản phẩm, quyền cân nhắc, loại trừ, đóng phí và yêu cầu chi trả |

- Mua bán: kiểm tra tổng trước thuế + VAT = tổng thanh toán; tạm ứng + còn lại = tổng; tỷ lệ tạm ứng làm tròn hai chữ số. So sánh tiền bằng số nguyên phần trăm đồng, tránh sai số số thực. Thuế suất do người dùng xác định, không tự áp mức thuế.
- Mẫu mua bán thương mại thông thường cho nhập mức phạt 0–8% phần nghĩa vụ vi phạm. Đây là phạm vi của mẫu, không phải khẳng định mọi giao dịch dân sự đều có trần 8%.
- Nhà ở: chọn đặt cọc cần số tiền lớn hơn 0; mua bán có thể không đặt cọc. Trần 5% chỉ được nhắc đúng phạm vi chủ đầu tư bán nhà hình thành trong tương lai, không áp tự động cho mọi giao dịch cá nhân.
- Bảo hiểm: ghi nhận riêng ngày nhận hợp đồng; không thay bằng ngày ký khi xác định thời gian cân nhắc. Quyền lợi và loại trừ phải đối chiếu tài liệu sản phẩm chính thức.
- Quy tắc số tiền đối chiếu được kiểm tra khi hoàn tất, cho phép lưu tạm khi người dùng đang sửa các ô liên quan. Giá trị sai định dạng hoặc ngoài phạm vi vẫn bị từ chối khi lưu.

## Nguồn pháp luật đối chiếu

Nội dung mẫu diễn giải điều khoản, không thay cho văn bản pháp luật hoặc việc kiểm tra hồ sơ thực tế. Nguồn chính thức đã đối chiếu:

- [Bộ luật Dân sự 2015](https://vanban.chinhphu.vn/?classid=1&docid=183188&pageid=27160): đặt cọc, thuê tài sản, dịch vụ và nghĩa vụ dân sự.
- [Luật Thương mại, bản hợp nhất 113/VBHN-VPQH](https://vanban.chinhphu.vn/?docid=215232&pageid=27160): chế tài, giới hạn phạt và lãi chậm trả theo phạm vi áp dụng.
- [Luật Nhà ở, bản hợp nhất 132/VBHN-VPQH](https://chinhphu.vn/?docid=215257&pageid=27160): điều kiện, hình thức và công chứng/chứng thực.
- [Giải thích của Bộ Xây dựng về đặt cọc nhà hình thành trong tương lai](https://baochinhphu.vn/dat-coc-mua-nha-o-hinh-thanh-trong-tuong-lai-the-nao-la-dung-quy-dinh-102251225153244482.htm): khoản 5 Điều 23 Luật Kinh doanh bất động sản.
- [Luật Kinh doanh bảo hiểm, bản hợp nhất 31/VBHN-VPQH](https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/3/31-vbhn-vpqh.pdf): Điều 19, 35, 37; đã bao gồm Luật 139/2025/QH15.

Việc sửa mẫu không tự cập nhật nội dung LegalSource/LegalKnowledgeChunk trong cơ sở dữ liệu. Danh sách luật và ngữ cảnh AI vẫn lấy từ kho luật đã nhập thành công, theo trạng thái hiệu lực; cần quản lý nhập bản cập nhật chính thức của từng nguồn trong môi trường triển khai.

## Cách sử dụng

1. Owner hoặc Staff vào **Soạn hợp đồng**, chọn mẫu lao động, dịch vụ hoặc mua bán và vai trò doanh nghiệp.
2. Bấm **Mở mẫu**. Văn bản xuất hiện ngay, không gọi AI và không trừ lượt.
3. Nhấp ô được tô màu để điền thông tin. Một thông tin xuất hiện nhiều nơi được cập nhật đồng thời. Có thể sửa câu chữ, định dạng, thêm bảng và hoàn tác ngay trên trang.
   Cuối văn bản có **Thêm phụ lục**. Mỗi phụ lục bắt đầu bằng dấu **TÁCH TRANG**, tiêu đề và vùng nhập nội dung; Word và bản in giữ ngắt trang này.
4. Nhập yêu cầu trong khung chat hoặc bấm micro để chuyển giọng nói tiếng Việt thành chữ. Kiểm tra chữ rồi chủ động gửi.
5. AI trả đề xuất trước/sau. Bấm **Áp dụng** để sửa văn bản hoặc **Bỏ qua** để giữ nguyên. Nếu văn bản đã thay đổi, cần yêu cầu đề xuất mới.
   Thanh chat có **Đính kèm tài liệu** (PDF có chữ, DOCX, TXT UTF-8; tối đa 3 tệp, 2 MB/tệp, 12.000 ký tự/tệp và 24.000 ký tự tổng cộng) và **Luật áp dụng** để xem căn cứ của mẫu. Tệp được trích chữ làm ngữ cảnh cho yêu cầu; không tự thay đổi hợp đồng. PDF ảnh chưa được nhận dạng chữ trong luồng này.
6. Kiểm tra bảng thông tin (các mục chưa điền không bắt buộc, mục đã điền phải hợp lệ) rồi bấm **Hoàn tất hợp đồng** và xác nhận nội dung. Staff tự hoàn tất bản nháp của mình, không cần Owner phê duyệt; sau đó có thể tải Word, in/lưu PDF hoặc chuyển sang kho hợp đồng để rà soát. Bản đang chờ duyệt từ luồng cũ cũng có thể tự hoàn tất. Owner vẫn truy cập được bản nháp trong tổ chức; Staff không được truy cập bản của người khác.

Màn điền biểu mẫu theo bước cũ đã được thay thế. Dữ liệu cũ được giữ; nút **Mở trình soạn mới** chuyển bản nháp sang trình soạn trực tiếp. Bản đã duyệt mở ở chế độ chỉ đọc.

## Lưu và tính lượt

Danh sách bản nháp có menu ba chấm để **Ghim lên đầu / Bỏ ghim** và **Xóa bản nháp**. Thứ tự ghim được lưu chung trong tổ chức; Staff chỉ thao tác bản do mình tạo. Chỉ xóa bản đang soạn, chưa gửi duyệt và không có yêu cầu AI đang xử lý. Xóa yêu cầu xác nhận, kiểm tra phiên bản và ẩn bản đó khỏi toàn bộ API bản nháp bằng dấu xóa trong dữ liệu. Hợp đồng đã chuyển vào kho và lịch sử tính lượt không bị xóa. Ghim không đổi phiên bản văn bản hay thời điểm sửa nội dung.

- Tự lưu sau khoảng 1,2 giây ngừng chỉnh sửa. Thanh trên cùng và chân trang phản ánh trạng thái lưu; khi lỗi có nút thử lưu lại.
- Mỗi yêu cầu trợ lý hoàn tất và lưu đề xuất thành công dùng một lượt soạn AI, kể cả khi người dùng bỏ qua. Yêu cầu AI thất bại được hoàn lượt đã giữ.
- Mở mẫu, chỉnh tay, lưu, áp dụng đề xuất và tải file không trừ lượt soạn.
- Gửi lại cùng mã yêu cầu đã thành công trả đề xuất cũ và không tính thêm lượt. Khóa xử lý và số phiên bản ngăn ghi đè từ nhiều yêu cầu.
- Hết lượt AI vẫn có thể soạn và lưu thủ công. Hạn mức rà soát theo trang hoạt động riêng.

## Dữ liệu và quyền

- Văn bản JSON có cấu trúc là nguồn chung cho trình soạn, nội dung chữ, Word và bản in. Chỉ cho phép đoạn văn, tiêu đề, danh sách, bảng và ô thông tin của mẫu; không nhận HTML/script tùy ý.
- Văn bản và hội thoại được mã hóa khi lưu. Các thông tin định danh đã biết và dữ liệu nhạy cảm được che trước khi gửi AI.
- Staff chỉ truy cập bản nháp của mình. Owner truy cập các bản trong doanh nghiệp. Cá nhân chỉ truy cập bản của chính mình, không cần tự tạo hoặc gán tổ chức.
- Chỉ bản đang soạn mới được sửa. Gửi duyệt và áp dụng đề xuất đều kiểm tra phiên bản phía server. Xóa ô thông tin khỏi văn bản cũng xóa giá trị liên quan để tránh duyệt với dữ liệu cũ.
- Giọng nói dùng khả năng nhận dạng của trình duyệt; trình duyệt có thể gửi âm thanh tới dịch vụ của nhà cung cấp. Ứng dụng không gửi âm thanh tới backend. Cần cấp quyền micro và dùng trình duyệt hỗ trợ; luôn có thể nhập bàn phím.
- Bản xem trước có chiều rộng A4, cuộn liên tục. Phân trang thực tế do Word hoặc trình duyệt khi in quyết định.

## Kiểm tra cục bộ

```powershell
cd backend
npm run build
npx jest --runInBand tests/templateStudio.test.js tests/contractDrafts.test.js tests/salesTemplate.test.js tests/templateLegalRules.test.js tests/validation-boundaries.test.js
cd ../frontend
npm run test:contract-drafts
npm run build
npm run test:contract-drafts:browser
```

Kiểm thử backend dùng MongoDB tạm và AI giả lập. Kiểm thử trình duyệt dùng backend giả lập, Chrome và micro giả lập, không gọi AI, thanh toán hay dữ liệu thật. Cần build backend trước khi chạy kiểm thử trình duyệt.
