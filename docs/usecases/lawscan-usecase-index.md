---
type: usecase-index
feature: lawscan
status: draft
updated: 2026-11-28
links:
  - docs/usecases/lawscan-usecase-1-account-access.drawio
  - docs/usecases/lawscan-usecase-2-organization.drawio
  - docs/usecases/lawscan-usecase-3-contract-review.drawio
  - docs/usecases/lawscan-usecase-4-drafting.drawio
  - docs/usecases/lawscan-usecase-5-expert-verification.drawio
  - docs/usecases/lawscan-usecase-6-plans-payments.drawio
  - docs/usecases/lawscan-usecase-7-legal-templates.drawio
  - docs/usecases/lawscan-usecase-8-users-reports.drawio
---

# LawScan — Use cases

## Diagrams

### 1. Account and access
<img src="lawscan-usecase-1-account-access.png" alt="Use case diagram 1: Account and access">

### 2. Organization and workspace
<img src="lawscan-usecase-2-organization.png" alt="Use case diagram 2: Organization and workspace">

### 3. Contracts and AI review
<img src="lawscan-usecase-3-contract-review.png" alt="Use case diagram 3: Contracts and AI review">

### 4. Contract drafting
<img src="lawscan-usecase-4-drafting.png" alt="Use case diagram 4: Contract drafting">

### 5. Expert verification
<img src="lawscan-usecase-5-expert-verification.png" alt="Use case diagram 5: Expert verification">

### 6. Plans and payments
<img src="lawscan-usecase-6-plans-payments.png" alt="Use case diagram 6: Plans and payments">

### 7. Legal sources and templates
<img src="lawscan-usecase-7-legal-templates.png" alt="Use case diagram 7: Legal sources and templates">

### 8. Users and reports
<img src="lawscan-usecase-8-users-reports.png" alt="Use case diagram 8: Users and reports">

Nguồn sửa: file `.drawio` cùng tên (mở bằng draw.io, sửa xong xuất lại `.png`). UC-07, UC-19, UC-21 xuất hiện ở 2 sơ đồ để thể hiện quan hệ phụ thuộc.

## Actors

| Actor | Loại | Mô tả |
|---|---|---|
| Owner | Primary | Chủ tổ chức. Kế thừa mọi use case của Staff; thêm quản lý tổ chức, lời mời, thành viên và gói. |
| Staff | Primary | Nhân viên tổ chức: hợp đồng, rà soát AI, soạn thảo, yêu cầu xác minh, báo cáo. |
| User | Primary | Tài khoản cá nhân: đăng ký, hợp đồng, rà soát AI, soạn thảo, gói cá nhân, tạo tổ chức, nhận lời mời. |
| Reviewer | Primary | Chuyên gia LawScan (Expert) xác minh kết quả rà soát. |
| Manager | Primary | Quản lý hệ thống: tổ chức, kho pháp lý, mẫu hợp đồng. |
| Admin | Primary | Quản trị viên: tài khoản người dùng, báo cáo. |
| Payment Gateway | System | payOS — xác nhận thanh toán qua webhook có chữ ký hoặc truy vấn trạng thái. |

- Requester ở UC-28 / UC-29 là User hoặc Staff đã gửi yêu cầu xác minh.
- Gói "Common actions (all roles)" (UC-04, 05, 06, 08, 09, 10, 11) dùng chung cho mọi role đã đăng ký; mỗi role nối 1 đường vào gói.

## Use cases

| ID | Use case | Actor | Gói | Description |
|---|---|---|---|---|
| UC-01 | View public pages | User | Personal account | Shows the home page, sample report and service plans. |
| UC-02 | Register account | User | Personal account | Creates an account after the email is verified. |
| UC-03 | Verify email | User | Personal account | Checks the 6-digit code sent by email and activates the account. |
| UC-04 | Log in | All roles | Common actions | Authenticates with email and password and opens the workspace of the role. |
| UC-05 | Log in with Google | All roles | Common actions | Authenticates with a Google credential when Google sign-in is configured. |
| UC-06 | Recover password | All roles | Common actions | Sends a code by email and sets a new password. |
| UC-07 | Preview invitation | User | Personal account | Shows the organization and status behind an invitation link. |
| UC-08 | Log out | All roles | Common actions | Clears the session cookies and cached private data. |
| UC-09 | Manage profile and avatar | All roles | Common actions | Updates name, phone and avatar. |
| UC-10 | Change password | All roles | Common actions | Replaces the password after checking the current one and ends other sessions. |
| UC-11 | View dashboard | All roles | Common actions | Shows figures for the role and current workspace. |
| UC-12 | Switch workspace | Owner, Staff | Organization and workspace | Moves between the organization and the personal workspace. |
| UC-13 | Create organization | User | Personal account | Creates a company and makes the user its Owner; grants a one-time trial. |
| UC-14 | Accept or decline invitation | User | Personal account | Joins the organization as Staff or rejects the invitation. |
| UC-15 | Upload contract | User, Owner, Staff | Contracts and AI review | Stores a PDF, DOCX, PNG or JPEG file and extracts its text. |
| UC-16 | Confirm contract type and party | User, Owner, Staff | Contracts and AI review | Confirms or corrects the type and own party detected by AI. |
| UC-17 | Manage contract list | User, Owner, Staff | Contracts and AI review | Searches, filters, opens and deletes contracts. |
| UC-18 | Manage contract versions | User, Owner, Staff | Contracts and AI review | Uploads a new version, attaches a separate upload as a version, or detaches the latest version. |
| UC-19 | Run AI review | User, Owner, Staff | Contracts and AI review | Confirms the cost and starts a background review of the current version. |
| UC-20 | Track, cancel or retry review | User, Owner, Staff | Contracts and AI review | Follows the stages, stops a running review, or retries a failed or cancelled one. |
| UC-21 | View review result | User, Owner, Staff | Contracts and AI review | Shows the summary, issue groups, evidence, legal references and proposed text. |
| UC-22 | View key terms | User, Owner, Staff | Contracts and AI review | Shows the main terms extracted from the contract. |
| UC-23 | Edit or remove proposed revision | User, Owner, Staff | Contracts and AI review | Adjusts the suggested text without rerunning AI. |
| UC-24 | View original document | User, Owner, Staff | Contracts and AI review | Shows the unmasked text or original file after confirmation. |
| UC-25 | Chat with contract assistant | User, Owner, Staff | Contracts and AI review | Answers questions from the contract, its review and legal excerpts. |
| UC-26 | Create share summary | User, Owner, Staff | Contracts and AI review | Builds a redacted summary to edit and copy. |
| UC-27 | Request expert verification | User, Owner, Staff | Expert verification | Sends the latest complete review to LawScan experts with consent. |
| UC-28 | Chat about verification | Requester (User, Staff), Reviewer | Expert verification | Exchanges text messages while the request is in progress. |
| UC-29 | Share full document with expert | Requester (User, Staff) | Expert verification | Allows the assigned expert to read the unmasked text and original file. |
| UC-30 | Create contract draft | User, Owner, Staff | Contract drafting | Opens a published template as a new draft. |
| UC-31 | Edit draft | User, Owner, Staff | Contract drafting | Fills fields and edits text with automatic saving. |
| UC-32 | Use drafting assistant | User, Owner, Staff | Contract drafting | Requests changes or a clause check and applies or dismisses proposals. |
| UC-33 | Finish and export draft | User, Owner, Staff | Contract drafting | Locks the draft and exports it as Word or print/PDF. |
| UC-34 | Transfer draft to review | Owner, Staff | Contract drafting | Creates a contract from a finished organization draft. |
| UC-35 | Manage organization | Owner | Organization and workspace | Updates organization data or deletes an empty organization. |
| UC-36 | Manage invitations | Owner | Organization and workspace | Sends, lists and revokes Staff invitations. |
| UC-37 | Remove member | Owner | Organization and workspace | Removes a Staff member and frees the seat. |
| UC-38 | View plan and usage | User, Owner | Plans and payments | Shows the current plan, period, remaining units and renewal state. |
| UC-39 | Buy, renew or upgrade plan | User, Owner | Plans and payments | Pays for a plan at the price decided by the server. |
| UC-40 | Schedule or cancel downgrade | User, Owner | Plans and payments | Selects a cheaper plan for the next period. |
| UC-41 | Buy top-up units | User, Owner | Plans and payments | Adds review, chat or drafting units to an active paid period. |
| UC-42 | Pay for one contract review | User | Plans and payments | Pays only for the units missing from the personal plan. |
| UC-43 | View payments, cancel order | User, Owner | Plans and payments | Shows payment history and cancels an unpaid order. |
| UC-44 | View reports | Owner, Staff, Reviewer, Manager, Admin | Reports | Shows statistics for the role; export where permitted. |
| UC-45 | Process payOS payment | Payment Gateway | Plans and payments | Confirms a payment by signed webhook or status query and activates the purchase. |
| UC-46 | Browse verification queue | Reviewer | Expert verification | Lists waiting requests and the expert's own requests. |
| UC-47 | Take verification request | Reviewer | Expert verification | Assigns a waiting request to one expert only. |
| UC-48 | Decide on a finding | Reviewer | Expert verification | Confirms, adjusts or rejects an AI finding. |
| UC-49 | Add or remove expert finding | Reviewer | Expert verification | Adds an issue the AI missed or removes an expert-added issue. |
| UC-50 | View shared full document | Reviewer | Expert verification | Reads the unmasked document when the requester shared it. |
| UC-51 | Approve or return verification | Reviewer | Expert verification | Completes the verification or returns it with a reason. |
| UC-52 | View own work | Reviewer | Expert verification | Lists current and past verification work. |
| UC-53 | View organizations | Manager | Legal sources and templates | Searches and reads the organization list. |
| UC-54 | Add legal source | Manager | Legal sources and templates | Previews a legal document and adds it to the knowledge base. |
| UC-55 | Maintain legal source | Manager | Legal sources and templates | Edits metadata, appends parts or deletes. Reading the file again and replacing content are available through the API only. |
| UC-56 | Track and resume ingestion | Manager | Legal sources and templates | Follows embedding progress and resumes a paused or failed job. |
| UC-57 | View legal source history | Manager | Legal sources and templates | Returns who changed a legal source and when (API only). |
| UC-58 | Edit managed template | Manager | Legal sources and templates | Creates a template from a supported type and edits its private version. |
| UC-59 | Publish or retire template | Manager | Legal sources and templates | Publishes an immutable version or stops a template from new use. |
| UC-60 | Search users | Admin | User management | Lists accounts with role and status filters. |
| UC-61 | Create user | Admin | User management | Creates a User, Expert, Manager or Administrator account. |
| UC-62 | Update, activate or lock user | Admin | User management | Changes account data, system role or active state. |
| UC-63 | Delete user | Admin | User management | Soft-deletes an account that is not an organization Owner. |

## Relationships

| Type | From | To | Rationale |
|---|---|---|---|
| include | UC-02 Register account | UC-03 Verify email | Tài khoản chỉ được tạo sau khi email đã xác minh. |
| include | UC-14 Accept or decline invitation | UC-07 Preview invitation | Người nhận xem tổ chức và trạng thái lời mời trước khi chấp nhận hoặc từ chối. |
| include | UC-39 Buy, renew or upgrade plan | UC-45 Process payOS payment | Gói chỉ kích hoạt khi payOS xác nhận thanh toán. |
| include | UC-41 Buy top-up units | UC-45 Process payOS payment | Lượt bổ sung chỉ cộng khi payOS xác nhận thanh toán. |
| include | UC-42 Pay for one contract review | UC-45 Process payOS payment | Lượt rà soát mua lẻ chỉ có hiệu lực khi payOS xác nhận thanh toán. |
| generalization | UC-05 Log in with Google | UC-04 Log in | Đăng nhập bằng Google là một cách đăng nhập. |
| extend | UC-42 Pay for one contract review | UC-19 Run AI review | Chỉ xảy ra khi gói cá nhân không đủ lượt cho lần rà soát. |
| extend | UC-23 Edit or remove proposed revision | UC-21 View review result | Tùy chọn khi xem kết quả; không chạy lại AI. |
| extend | UC-27 Request expert verification | UC-21 View review result | Tùy chọn, chỉ khi đã có lượt rà soát hoàn tất. |
| extend | UC-29 Share full document with expert | UC-27 Request expert verification | Requester chọn chia sẻ bản đầy đủ trong khi yêu cầu đang xử lý. |
| extend | UC-32 Use drafting assistant | UC-31 Edit draft | Tùy chọn trong lúc soạn; đề xuất có thể áp dụng hoặc bỏ qua. |
| extend | UC-34 Transfer draft to review | UC-33 Finish and export draft | Chỉ với bản nháp tổ chức đã hoàn tất (Owner, Staff). |
| extend | UC-47 Take verification request | UC-46 Browse verification queue | Reviewer nhận một yêu cầu đang chờ từ hàng chờ. |
| generalization (actor) | Owner | Staff | Owner kế thừa mọi use case của Staff. |
