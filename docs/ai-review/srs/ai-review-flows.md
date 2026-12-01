---
type: srs-flows
feature: ai-review
updated: 2026-10-19
---

# AI Review — Flows

## Flow: Gửi yêu cầu rà soát hợp đồng
**Trigger**: Người dùng bấm "Rà soát" trên một hợp đồng đã tải lên
**Related UC**: TBD
**Related FR**: TBD
**Related E**: TBD

```mermaid
sequenceDiagram
    actor User as User
    participant Web as Web (contractsApi + Next route /api/contracts/[id]/review)
    participant RC as review.controller
    participant RS as review.service
    participant US as usage.service
    participant DB as MongoDB
    participant Q as BullMQ (reviewWorker.enqueueReview)

    User->>Web: contractsApi.startReview(contractId, idempotencyKey, analysisFocus)
    Web->>RC: POST /api/v1/contracts/:id/reviews (Bearer lawscan_access, Idempotency-Key, {analysisFocus})
    RC->>DB: contractService.getContractById(orgId, contractId)
    DB-->>RC: contract {type, ourParty}
    RC->>RC: assertPersonalReviewContract(type, ourParty) or assertBusinessReviewContract(type)
    RC->>RS: startReview({orgId, userId, contractId, idempotencyKey, analysisFocus})
    RS->>DB: findReplay - ReviewModel.findOne({orgId, idempotencyKey})
    RS->>DB: getCurrentVersion(contractId)
    DB-->>RS: version {extractionStatus}
    RS->>Q: releaseLostActiveReview - isReviewJobAlive(activeReviewId)
    RS->>DB: ReviewModel.findOne({contractId, activeLock: true})
    RS->>US: reserveUsage({orgId, userId, contractId, kind: analysis, idempotencyKey, payload: {versionId}}, now, 30 min)
    US->>DB: SubscriptionPeriod check plan and quota, $inc analysisReserved, UsageRun.create(status reserved)
    Note over RC,US: Stops at the first matching condition, in the order of the branches below

    alt A1 - getContractById finds no contract in orgId
        RC-->>Web: 404 Contract not found
        Web-->>User: Show contract not found
    else A6 - Contract type not allowed for this account
        RC-->>Web: 400 Personal or Business accounts can only review listed contract types
        Web-->>User: Show contract type not supported for review
    else Duplicate - findReplay returns an existing review
        RS-->>RC: {review, replayed: true}
        RC-->>Web: 200 {review, replayed: true}
        Web-->>User: Show progress of the existing review
    else A2 - extractionStatus is pending, failed or unsupported
        RS-->>RC: AppError.badRequest
        RC-->>Web: 400 No uploaded file or text could not be extracted
        Web-->>User: Ask to upload the contract file again
    else A3 - A review with activeLock already exists
        RS-->>RC: AppError.conflict
        RC-->>Web: 409 A review is already running
        Web-->>User: Ask to wait for the current review
    else A4 - reserveUsage finds no active Business plan period
        US-->>RS: AppError 403
        RC-->>Web: 403 An active Business plan is required to use AI
        Web-->>User: Ask to subscribe to the Business plan
    else A5 - analysisUsed plus analysisReserved reaches analysisLimit
        US-->>RS: AppError 403
        RC-->>Web: 403 analysis quota exhausted
        Web-->>User: Suggest upgrading or waiting for the next period
    else Valid
        US-->>RS: {run: {_id}, replayed: false}
        RS->>DB: ReviewModel.create({contractId, versionId, orgId, requestedBy, idempotencyKey, usageRunId, analysisFocus, activeLock: true})
        DB-->>RS: review {_id, status: queued}
        RS->>Q: enqueueReview({reviewId, orgId, usageRunId}) with jobId reviewId, attempts 2
        Q-->>RS: job
        RS-->>RC: {review, replayed: false}
        RC-->>Web: 202 {success, data: review} with Location /api/v1/reviews/:reviewId
        Web-->>User: Show review progress screen
    end
```

## Flow: Xử lý rà soát nền và theo dõi tiến độ
**Trigger**: Phiên rà soát vừa được đưa vào hàng đợi xử lý nền
**Related UC**: TBD
**Related FR**: TBD
**Related E**: —

```mermaid
sequenceDiagram
    participant Web as Web (contractsApi.streamReview)
    participant RC as review.controller
    participant W as reviewWorker (processReview)
    participant US as usage.service
    participant AN as analysis services
    participant DB as MongoDB

    Web->>RC: GET /api/v1/reviews/:reviewId/events (SSE)
    RC->>DB: reviewService.getReview(orgId, reviewId)
    RC->>W: subscribeToReview(reviewId, listener)
    Note over Web,RC: openSseStream, also re-checks every 5s (STREAM_POLL_MS)

    W->>DB: runReview - ReviewModel.findById(reviewId)
    DB-->>W: review {orgId, contractId, versionId, stages, analysisFocus}
    W->>US: extendUsageLease(usageRunId)
    US-->>W: true
    Note over W,US: keepCreditReserved calls extendUsageLease every 60s
    W->>DB: updateReview({status: running, startedAt})
    W--)RC: job.updateProgress, QueueEvents progress
    RC->>DB: getReview(orgId, reviewId)
    RC--)Web: SSE event review {status, currentStage, stageDetail}

    loop waitForExtraction every 2s, up to 15 min
        W->>DB: ContractVersionModel.findById(versionId) select extractionStatus, extractionProgress
        DB-->>W: {extractionStatus: processing, processedPages, totalPages}
        W->>DB: updateReview({currentStage: waiting_for_extraction, stageDetail: x/y pages})
    end

    W->>AN: runStage segmentation - segmentClauses(orgId, contractId, signal)
    AN->>DB: getCurrentVersionWithText, segmentContractClauses via generateJson, ClauseModel.insertMany
    AN-->>W: done
    W->>DB: updateReview({stages.segmentation: completed})

    par summary stage
        W->>AN: generateContractSummary(orgId, contractId, analysisFocus, signal)
        AN->>DB: summarizeContract via generateJson, ContractVersionModel.updateOne(summaryPoints)
        AN-->>W: done
    and riskDetection stage
        W->>AN: runPlaybookReview(orgId, contractId, reviewId, analysisFocus, onDetail, signal)
        AN->>DB: RiskFindingModel.insertMany, issueCounts, checkCoverage, overallAssessment, keyTerms
        AN-->>W: done
    end

    W->>US: finishUsage(orgId, usageRunId, true, {reviewId})
    US->>DB: UsageRun status succeeded, analysisReserved -1, analysisUsed +1
    W->>DB: buildReviewResult(versionId) - ContractVersion, Clause, RiskFinding
    DB-->>W: {issueCounts, checkCoverage, overallAssessment, summaryPoints, summarySources, clauseCount, keyTerms, findings}
    W->>DB: updateReview({status: completed, finishedAt, result}) unset activeLock
    W--)RC: QueueEvents completed
    RC->>DB: getReview(orgId, reviewId)
    RC--)Web: SSE event review {status: completed, result}, stream end
```

## Flow: Phát hiện rủi ro hợp đồng
**Trigger**: reviewWorker gọi `runPlaybookReview` ở giai đoạn riskDetection
**Related UC**: TBD
**Related FR**: TBD
**Related E**: —

Nguyên tắc: AI chỉ đọc và trích dẫn; mọi kết luận do phép kiểm trong playbook (dữ liệu có phiên bản, có căn cứ, đã duyệt) quyết định bằng code. Không có mức rủi ro cao/trung bình/thấp.

Playbook là dữ liệu trong MongoDB do Manager quản lý (xem flow "Quản lý bộ tiêu chí rà soát"). Mỗi lượt rà soát chốt `playbookReleaseId` (phiên bản đang áp dụng) ngay khi được tạo, nên một phiên bản mới được áp dụng giữa chừng không làm đổi tiêu chí của lượt đang chạy.

```mermaid
sequenceDiagram
    participant W as reviewWorker
    participant PR as playbookReview.service
    participant EV as playbookEvidence.service
    participant EL as playbookEvaluation.service
    participant PB as playbook.service
    participant RL as playbookRelease.service
    participant LR as legalRetrieval.service
    participant LLM as llm.service (Gemini)
    participant DB as MongoDB

    W->>PR: runPlaybookReview(orgId, contractId, reviewId, playbookReleaseId, analysisFocus, onProgress, signal)
    PR->>DB: contract, version {extractedText}, buildReviewContext
    PR->>RL: getPlaybookRelease(playbookReleaseId)
    RL->>DB: PlaybookRelease {definitionJson} (chỉ đọc lần đầu, sau đó dùng bộ nhớ đệm theo id)
    RL-->>PR: PlaybookRegistry
    PR->>DB: claimStage(riskDetection, reviewId), Clause.find({versionId, reviewId}) với loại điều khoản
    Note over PR: Redactor che PII cho mọi prompt
    PR->>EV: collectContractEvidence (collecting_evidence)
    EV->>EV: playbook theo loại điều khoản trong registry, chỉ phép kiểm đã duyệt
    EV->>LLM: ② điền trường theo nhóm điều khoản (kèm câu trích)
    EV->>EV: kiểm câu trích tồn tại + hỗ trợ giá trị (số liệu bằng code)
    EV->>LLM: ③ tìm trường còn trống trong toàn văn + tình tiết + điều khoản bị phân loại nhầm
    EV->>LLM: kiểm chứng độc lập (có/không, tình tiết, số suy ra)
    EV-->>PR: ContractEvidence
    PR->>EL: evaluateContract (evaluating_checks)
    EL->>PB: verifyPlaybookArticleRefs (tra đúng Điều, kiểm cụm từ neo)
    PB->>DB: LegalSource còn hiệu lực + LegalKnowledgeChunk
    EL->>EL: chấm từng phép kiểm + kiểm tra toàn văn VB-01..VB-06
    EL-->>PR: kết quả: Đạt / Chưa rõ ràng / Thiếu nội dung / Nên thương lượng / Vi phạm / Lỗi soạn thảo / Chưa xác minh được / Không kiểm tra được
    par preparing_suggestions
        PR->>LLM: ⑥ tối đa 3 câu hỏi cho chuyên gia về điểm playbook chưa có (kèm câu trích, không kết luận pháp lý)
        PR->>LR: searchLegalChunks — 3 đoạn luật ứng viên cho mỗi câu hỏi
        PR->>LLM: kiểm lại câu hỏi với toàn văn, chọn đoạn luật trực tiếp liên quan hoặc không chọn
        PR->>LLM: đánh giá tổng quan chỉ từ kết quả phép kiểm, mỗi ý kèm mã phép kiểm (code lọc lại)
    and
        PR->>LLM: ⑦ gợi ý sửa (câu gốc phải có nguyên văn trong điều khoản)
    end
    PR->>DB: insert RiskFinding {playbookVersion, playbookReleaseId} + RiskCitation (snapshot), xoá bản cũ của review này (saving_findings)
    PR->>DB: ContractVersion {issueCounts, checkCoverage, overallAssessment, assessmentSources, keyTerms}
    PR-->>W: done
```

Danh mục đầy đủ các phép kiểm, căn cứ và trạng thái xác minh điều luật: [playbook-catalog.md](../playbook-catalog.md) (xuất từ phiên bản đang áp dụng bằng `GET /manager/playbooks/releases/{id}/catalog`).

| Kết quả của phép kiểm | Khi nào | Lưu thành |
| --- | --- | --- |
| Đạt | Hợp đồng đáp ứng tiêu chí | Chỉ đếm trong `checkCoverage.passed` |
| Chưa rõ ràng / Thiếu nội dung / Nên thương lượng | Phép kiểm nhóm rõ ràng / đầy đủ / cân bằng không đạt | `RiskFinding` `outcome=failed` |
| Vi phạm | Phép kiểm tuân thủ không đạt, điều luật **và** điều kiện áp dụng đều đã xác minh | `RiskFinding` `checkGroup=compliance` |
| Lỗi soạn thảo | Kiểm tra toàn văn VB-01..VB-04: chỗ trống, dẫn chiếu đến điều hoặc phụ lục không có, số tiền bằng số khác bằng chữ | `RiskFinding` `checkGroup=drafting` |
| Chưa xác minh được | Phép kiểm tuân thủ không đạt nhưng chưa xác định được tình tiết hoặc điều luật | `RiskFinding` `outcome=unverified` |
| Không kiểm tra được | Giá trị đọc từ hợp đồng không chắc chắn | `checkCoverage.notCheckedItems` |
| Đề nghị chuyên gia xem xét | AI đặt câu hỏi về điểm playbook chưa có; không trùng vị trí với vấn đề đã báo; câu có kết luận pháp lý hoặc nêu tên luật, điều luật bị loại bằng code | `RiskFinding` `findingType=referral`, không tính vào `issueCounts.total` |

## Flow: Quản lý bộ tiêu chí rà soát
**Trigger**: Manager sửa tiêu chí trên trang quản lý bộ tiêu chí
**Related UC**: TBD
**Related FR**: TBD
**Related E**: —

Bộ tiêu chí (playbook) gồm danh sách điều kiện áp dụng (fact), playbook theo loại điều khoản và playbook theo loại hợp đồng. Mỗi phần là một `PlaybookUnit` có bản nháp riêng; bản nháp chỉ ảnh hưởng tới rà soát sau khi được áp dụng thành một `PlaybookRelease` (bản chụp toàn bộ, không sửa được, đánh số 1.3.0, 1.4.0, ...). Cách đánh giá (loại phép kiểm, quy tắc kết luận, kiểm tra toàn văn VB-01..VB-06) nằm trong code; Manager chỉ chọn loại phép kiểm có sẵn và điền tham số, căn cứ, câu lệnh trích xuất cho AI.

```mermaid
sequenceDiagram
    actor M as Manager
    participant API as /manager/playbooks
    participant U as playbookUnit.service
    participant P as playbookPublish.service
    participant T as playbookTestRun worker
    participant KB as Kho pháp lý
    participant DB as MongoDB

    M->>API: GET /meta, GET /units
    M->>API: PATCH /units/:id {revision, definition}
    API->>U: kiểm tra schema, mã tiêu chí, loại điều khoản, tiêu chí đã áp dụng không bị xoá
    U->>DB: PlaybookUnit.draftJson, revision + 1
    M->>API: GET /candidate
    API->>P: ghép bản nháp của mọi unit đang dùng
    P->>KB: xác minh từng điều luật trích dẫn
    P-->>M: valid, problems, unverifiedRefs, changes, testRun.required
    opt Có sửa câu lệnh trích xuất cho AI
        M->>API: POST /test-runs (tệp hợp đồng mẫu)
        API->>T: hàng đợi playbook-test-run
        T->>T: đọc tệp, tách điều khoản, chạy bản nháp và bản đang áp dụng
        T->>DB: PlaybookTestRun {kết quả mã hoá, khác biệt draft_change / ai_variance}, xoá sau 7 ngày
    end
    M->>API: POST /publish {baseReleaseId, unitRevisions}
    API->>P: kiểm tra lại, chặn nếu còn lỗi, điều luật chưa xác minh hoặc chưa chạy thử
    P->>DB: transaction: release cũ superseded, release mới active
    Note over DB: Lượt rà soát tạo sau đó chốt release mới
    KB--)P: văn bản luật nạp xong, sửa hoặc xoá
    P->>DB: PlaybookRelease.verification (GET /legal-check liệt kê tiêu chí cần xem lại)
    opt Quay lại phiên bản cũ
        M->>API: POST /releases/:id/activate
    end
```

| Quy tắc | Khi vi phạm |
| --- | --- |
| Lưu bản nháp phải gửi đúng `revision` đang có | 409 `PLAYBOOK_UNIT_CHANGED` |
| Tiêu chí đã áp dụng không được xoá hay đổi mã; muốn bỏ thì đặt `review.status = rejected` | 400 `PLAYBOOK_CHECK_REMOVED` |
| Mỗi mã tiêu chí và mỗi loại điều khoản chỉ thuộc một playbook | 409 `PLAYBOOK_CHECK_CODE_TAKEN`, `PLAYBOOK_CLAUSE_TYPE_TAKEN` |
| Bản ứng viên phải qua validator và mọi điều luật trích dẫn phải xác minh được trong kho pháp lý | 400 `PLAYBOOK_INVALID` |
| Sửa câu lệnh trích xuất thì phải có một lần chạy thử hoàn tất với đúng các câu lệnh đó | 409 `PLAYBOOK_TEST_RUN_REQUIRED` |
| Áp dụng đúng bản ứng viên đã kiểm tra | 409 `PLAYBOOK_CANDIDATE_CHANGED` |

Lần đầu khởi động trên một cơ sở dữ liệu trống, hệ thống tạo phiên bản 1.3.0 từ `backend/src/data/playbook-seed-1.3.0.json`. Sau đó mọi thay đổi đi qua các API trên; sửa tệp JSON không ảnh hưởng tới cơ sở dữ liệu đã có phiên bản.
