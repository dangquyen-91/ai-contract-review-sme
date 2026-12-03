---
type: srs-erd
feature: core-data-model
updated: 2026-12-02
---

# core-data-model — Entity Relationship Diagram

> Scope: full data model of AI Contract Review — 38 entities (36 implemented, 2 planned), 8 business groups

## Diagram

```mermaid
erDiagram
    ROLE |o--o{ USER : ""
    ROLE ||--o{ MEMBERSHIP : ""
    USER ||--o| MEMBERSHIP : ""
    ORGANIZATION ||--o{ MEMBERSHIP : ""
    USER |o--o{ MEMBERSHIP : ""
    ORGANIZATION ||--o{ ORG_INVITATION : ""
    USER ||--o{ ORG_INVITATION : ""
    USER |o--o{ ORG_INVITATION : ""
    ORGANIZATION |o--o| SUBSCRIPTION : ""
    USER |o--o| SUBSCRIPTION : ""
    PLAN |o--o{ SUBSCRIPTION : ""
    ORGANIZATION ||--o{ SUB_PERIOD : ""
    PLAN ||--o{ SUB_PERIOD : ""
    ORGANIZATION ||--o{ PAYMENT : ""
    USER ||--o{ PAYMENT : ""
    PLAN |o--o{ PAYMENT : ""
    PAYMENT |o--o| SUB_PERIOD : ""
    CONTRACT |o--o{ PAYMENT : ""
    CONTRACT_VER |o--o{ PAYMENT : ""
    SUB_PERIOD |o--o{ USAGE_RUN : ""
    ORGANIZATION ||--o{ USAGE_RUN : ""
    USER ||--o{ USAGE_RUN : ""
    CONTRACT |o--o{ USAGE_RUN : ""
    CONTRACT_VER |o--o{ USAGE_RUN : ""
    TOP_UP_PACK ||--o{ USAGE_TOP_UP : ""
    TOP_UP_PACK |o--o{ PAYMENT : ""
    SUB_PERIOD ||--o{ USAGE_TOP_UP : ""
    ORGANIZATION ||--o{ USAGE_TOP_UP : ""
    ORGANIZATION |o--o{ CONTRACT : ""
    USER ||--o{ CONTRACT : ""
    CT_PROFILE ||--o{ CONTRACT : ""
    INDUSTRY |o--o{ CONTRACT : ""
    CONTRACT ||--o{ CONTRACT_VER : ""
    REVIEW |o--o{ CONTRACT_VER : ""
    USER ||--o{ CONTRACT_VER : ""
    CONTRACT_VER ||--o{ CLAUSE : ""
    CLAUSE_TYPE ||--o{ CLAUSE : ""
    REVIEW ||--o{ CLAUSE : ""
    CONTRACT_VER ||--o{ RISK_FINDING : ""
    REVIEW ||--o{ RISK_FINDING : ""
    CLAUSE |o--o{ RISK_FINDING : ""
    CLAUSE_TYPE |o--o{ RISK_FINDING : ""
    CONTRACT ||--o{ REVIEW : ""
    CONTRACT_VER ||--o{ REVIEW : ""
    USER ||--o{ REVIEW : ""
    USAGE_RUN ||--o| REVIEW : ""
    USER |o--o{ LEGAL_SOURCE : ""
    LEGAL_SOURCE ||--o{ LEGAL_SOURCE_EVENT : ""
    USER ||--o{ LEGAL_SOURCE_EVENT : ""
    CONTRACT_VER ||--o{ CHAT_MESSAGE : ""
    USER ||--o{ CHAT_MESSAGE : ""
    CHAT_MESSAGE }o--o{ LEGAL_CHUNK : ""
    CT_PROFILE }o--o{ CLAUSE_TYPE : ""
    CT_PROFILE }o--o{ LEGAL_SOURCE : ""
    LEGAL_SOURCE ||--o{ LEGAL_CHUNK : ""
    RISK_FINDING ||--o{ RISK_CITATION : ""
    LEGAL_CHUNK ||--o{ RISK_CITATION : ""
    LEGAL_SOURCE |o--o{ RISK_CITATION : ""
    RISK_FINDING }o--o{ LEGAL_CHUNK : ""
    ORGANIZATION |o--o{ AUDIT_EVENT : ""
    USER |o--o{ AUDIT_EVENT : ""
    USER ||--o{ NOTIFICATION : ""
    REVIEW ||--o| EXPERT_REVIEW : ""
    USER ||--o{ EXPERT_REVIEW : ""
    EXPERT_REVIEW ||--o{ EXPERT_ACTION : ""
    RISK_FINDING |o--o{ EXPERT_ACTION : ""
    USER ||--o{ EXPERT_ACTION : ""
    EXPERT_REVIEW ||--o{ EXPERT_WORK_RECORD : ""
    REVIEW ||--o{ EXPERT_WORK_RECORD : ""
    CONTRACT ||--o{ EXPERT_WORK_RECORD : ""
    USER ||--o{ EXPERT_WORK_RECORD : ""
    EXPERT_REVIEW ||--o{ EXPERT_CHAT_MESSAGE : ""
    CONTRACT ||--o{ EXPERT_CHAT_MESSAGE : ""
    USER ||--o{ EXPERT_CHAT_MESSAGE : ""
    REVIEW ||--o{ REPORT : ""
    USER ||--o{ REPORT : ""
    ORGANIZATION |o--o{ CONTRACT_DRAFT : ""
    USER ||--o{ CONTRACT_DRAFT : ""
    CONTRACT_DRAFT |o--o| CONTRACT : ""
    CONTRACT_DRAFT |o--o{ USAGE_RUN : ""
    CONTRACT_DRAFT }o--o{ LEGAL_SOURCE : ""
    CONTRACT_DRAFT ||--o{ DRAFT_PROPOSAL : ""
    USER ||--o{ DRAFT_PROPOSAL : ""
    MANAGED_TEMPLATE |o--o{ CONTRACT_DRAFT : ""
    USER |o--o{ MANAGED_TEMPLATE : ""
    USER |o--o{ PLAYBOOK_UNIT : ""
    PLAYBOOK_UNIT }o--o{ PLAYBOOK_RELEASE : ""
    USER |o--o{ PLAYBOOK_RELEASE : ""
    PLAYBOOK_RELEASE |o--o{ REVIEW : ""
    PLAYBOOK_RELEASE |o--o{ RISK_FINDING : ""
    PLAYBOOK_RELEASE ||--o{ PLAYBOOK_TEST_RUN : ""
    USER ||--o{ PLAYBOOK_TEST_RUN : ""
    PLAYBOOK_TEST_RUN |o--o{ PLAYBOOK_TEST_RUN : ""

    ORGANIZATION {
        ObjectId _id PK
        String name
        String taxCode
        String address
        AddressDetails addressDetails "embedded"
        String industry
    }

    USER {
        ObjectId _id PK
        String platformRole FK
        String name
        String phone
        String avatarUrl
        String email UK
        Boolean hasPassword
        Boolean isActive
        Date deletedAt
        Boolean hasCompletedOnboarding
        Number permissionsVersion
        Number authVersion
        Date emailVerifiedAt
        String googleSubject UK
    }

    ROLE {
        ObjectId _id PK
        String code UK
        String name
        String description
        String scope
        Boolean isSystemRole
    }

    MEMBERSHIP {
        ObjectId _id PK
        ObjectId userId FK, UK
        ObjectId orgId FK
        String role FK
        ObjectId invitedBy FK
        Date joinedAt
    }

    ORG_INVITATION {
        ObjectId _id PK
        ObjectId orgId FK
        String email
        String role
        ObjectId invitedBy FK
        String status
        Date expiresAt
        ObjectId acceptedBy FK
        Date acceptedAt
    }

    PLAN {
        ObjectId _id PK
        String code UK
        String name
        String audience
        Number price
        String currency
        Number analysisLimit
        Number draftingLimit
        Number chatLimit
        Number memberLimit
        Boolean expertSupport
    }

    SUBSCRIPTION {
        ObjectId _id PK
        String accountType
        ObjectId orgId FK, UK
        ScheduledDowngrade scheduledDowngrade FK "embedded: planCode, effectiveAt"
    }

    SUB_PERIOD {
        ObjectId _id PK
        ObjectId orgId FK
        String key UK
        PlanSnapshot plan FK "embedded copy of PLAN"
        Date startsAt
        Date endsAt
        Date cancelledAt
        String paymentReference UK
        String paymentAction
        Number paidAmount
        Number analysisUsed
        Number analysisReserved
        Number draftingUsed
        Number draftingReserved
        Number chatUsed
        Number chatReserved
        Number analysisBonus
        Number draftingBonus
        Number chatBonus
    }

    TOP_UP_PACK {
        ObjectId _id PK
        String code UK
        String name
        String audience
        String kind
        Number units
        Number price
        String currency
    }

    USAGE_TOP_UP {
        ObjectId _id PK
        ObjectId orgId FK
        ObjectId periodId FK
        String packCode FK
        String kind
        Number units
        Number amount
        String paymentReference UK
    }

    USAGE_RUN {
        ObjectId _id PK
        ObjectId orgId FK
        ObjectId userId FK
        ObjectId contractId FK
        ObjectId versionId FK
        ObjectId draftId FK
        ObjectId periodId FK
        Boolean chargedToContract
        Number planUnits
        String kind
        Number units
        Number pageCount
        String idempotencyKey
        String fingerprint
        String status
        Date leaseExpiresAt
        String error
    }

    PAYMENT {
        ObjectId _id PK
        Number orderCode UK
        ObjectId orgId FK
        ObjectId createdBy FK
        String idempotencyKey
        String purpose
        String planCode FK
        String packCode FK
        String topUpKind
        Number topUpUnits
        ObjectId contractId FK
        ObjectId versionId FK
        Number pageCount
        Number reviewUnits
        Boolean topsUpPaidReview
        Number unitPrice
        String action
        Number amount
        String currency
        String status
        Boolean isOpen
        String paymentLinkId
        String checkoutUrl
        String qrCode
        Date expiresAt
        Date quotedAt
        Date paidAt
        Date fulfilledAt
        ObjectId subscriptionPeriodId FK
        String fulfillmentError
        InvoiceRequest invoiceRequest FK "embedded: buyer, tax code, invoice number"
        String providerError
    }

    CONTRACT {
        ObjectId _id PK
        String ownerType
        ObjectId orgId FK
        ObjectId uploadedBy FK
        String title
        String type FK
        String ourParty
        String industry FK
        String status
        Classification classification "embedded"
        PaidReview paidReview "embedded"
        ReviewChat reviewChat "embedded"
    }

    CONTRACT_VER {
        ObjectId _id PK
        ObjectId contractId FK
        Number versionNumber
        ObjectId createdBy FK
        String fileName
        String mimeType
        String fileFormat
        String fileKey
        String fileResourceType
        String fileDeliveryType
        String fileHash
        String note
        String extractedText
        String extractionStatus
        String extractionError
        String extractionErrorCode
        Date extractionStartedAt
        ExtractionProgress extractionProgress "embedded"
        ExtractionQuality extractionQuality "embedded"
        RedactionSummary redactionSummary "embedded"
        String segmentationStatus
        String segmentationError
        Date segmentationStartedAt
        ObjectId segmentationReviewId FK
        String riskDetectionStatus
        String riskDetectionError
        Date riskDetectionStartedAt
        ObjectId riskDetectionReviewId FK
        String summaryStatus
        String summaryError
        Date summaryStartedAt
        ObjectId summaryReviewId FK
        IssueCounts issueCounts "embedded"
        CheckCoverage checkCoverage "embedded"
        String[] overallAssessment
        AssessmentSource[] assessmentSources "embedded"
        String[] summaryPoints
        SummarySource[] summarySources "embedded"
        KeyTerm[] keyTerms "embedded"
        Date keyTermsExtractedAt
        String analysisFocus
    }

    CLAUSE {
        ObjectId _id PK
        ObjectId contractVersionId FK
        ObjectId reviewId FK
        ObjectId orgId FK
        Number index
        String title
        String text
        Number startOffset
        Number endOffset
        ObjectId clauseTypeId FK
        String summary
        String summaryKind
    }

    CLAUSE_TYPE {
        ObjectId _id PK
        String code UK
        String name
        String description
    }

    CT_PROFILE {
        ObjectId _id PK
        String code UK
        String[] aliases
        String name
        String promptLabel
        String segment
        Party[] parties "embedded"
        String[] governingLaws
        String[] legalSourceCodes FK
        String[] clauseCategories FK
        String[] redactionPolicy
    }

    INDUSTRY {
        ObjectId _id PK
        String code UK
        String name
    }

    RISK_FINDING {
        ObjectId _id PK
        ObjectId contractVersionId FK
        ObjectId reviewId FK
        ObjectId orgId FK
        ObjectId clauseId FK
        ObjectId expectedClauseTypeId FK
        String findingType
        String checkCode
        String checkGroup
        String outcome
        String label
        String playbookVersion
        ObjectId playbookReleaseId FK
        Boolean neutral
        FindingEvidence[] evidence "embedded"
        Mixed observed
        Number limit
        String vagueTerm
        String reason
        String question
        FindingBasis basis "embedded"
        Boolean noVerifiedLegalBasis
        String title
        String[] problem
        String[] consequences
        LegalBasis[] legalBasis "embedded"
        String[] recommendations
        ProposedRevision proposedRevision "embedded"
        String status
        String detectedBy
        FindingVerification verification "embedded"
    }

    REVIEW {
        ObjectId _id PK
        ObjectId contractId FK
        ObjectId versionId FK
        ObjectId orgId FK
        ObjectId requestedBy FK
        String idempotencyKey
        ObjectId usageRunId FK
        String status
        Boolean activeLock
        String currentStage
        String stageDetail
        StageStatus stages "embedded"
        String analysisFocus
        ObjectId playbookReleaseId FK
        String aiModel
        String error
        String errorCode
        Boolean cancelRequested
        Date startedAt
        Date finishedAt
        ReviewResult result "embedded"
    }

    CHAT_MESSAGE {
        ObjectId _id PK
        ObjectId contractVersionId FK
        ObjectId orgId FK
        ObjectId userId FK
        String role
        String content
        ChatLegalSource[] legalSources "embedded"
    }

    LEGAL_SOURCE {
        ObjectId _id PK
        String code UK
        String title
        String documentNumber
        String sourceType
        String status
        String issuingBody
        String signer
        String legalField
        String issuingPlace
        String gazette
        String citationLabel
        Date issuedDate
        Date effectiveDate
        Date expiryDate
        LegalSourceOrigin origin "embedded"
        String textKind
        String[] consolidatedThrough
        LegalCoverage coverage "embedded"
        LegalIngestion ingestion "embedded"
        LegalSourcePart[] parts "embedded"
        LegalSourcePart[] previousParts "embedded"
        ObjectId createdBy FK
        ObjectId updatedBy FK
    }

    LEGAL_SOURCE_EVENT {
        ObjectId _id PK
        ObjectId legalSourceId FK
        String code
        String title
        String action
        ObjectId actorId FK
        String actorRole
        Mixed details
    }

    LEGAL_CHUNK {
        ObjectId _id PK
        ObjectId legalSourceId FK
        Number order
        String chunkText
        String articleRef
        Number articleNumber
        String articleKey
        String articleTitle
        Number clauseFrom
        Number clauseTo
        LegalHeading[] hierarchy "embedded"
        String embeddingModel
    }

    RISK_CITATION {
        ObjectId _id PK
        ObjectId riskFindingId FK
        ObjectId legalKnowledgeChunkId FK
        Number relevanceScore
        String citationLabel
        String sourceTitle
        String articleRef
        String chunkText
        ObjectId legalSourceId FK
        String documentNumber
        LegalSourceOrigin origin "embedded"
    }

    EXPERT_REVIEW {
        ObjectId _id PK
        ObjectId reviewId FK "unique"
        ObjectId contractId FK
        ObjectId orgId FK
        String status
        Number attempt
        Number chatSequence
        ObjectId requestedBy FK
        String requestNote
        Date requestedAt
        Date consentedAt
        ObjectId consentedBy FK
        Boolean shareOriginalFile
        ObjectId expertId FK
        Date assignedAt
        Date completedAt
        String decisionNote
    }

    EXPERT_ACTION {
        ObjectId _id PK
        ObjectId expertReviewId FK
        ObjectId orgId FK
        ObjectId riskFindingId FK
        ObjectId expertId FK
        Number attempt
        String action
        String reason
        FindingSnapshot before "embedded"
        FindingSnapshot after "embedded"
    }

    EXPERT_WORK_RECORD {
        ObjectId _id PK
        ObjectId expertReviewId FK
        ObjectId reviewId FK
        ObjectId contractId FK
        ObjectId expertId FK
        ObjectId requestedBy FK
        Number attempt
        String status
        String title
        String contractType
        Date requestedAt
        Date assignedAt
        Date completedAt
        String decisionNote
        String workspaceJson
    }

    EXPERT_CHAT_MESSAGE {
        ObjectId _id PK
        ObjectId expertReviewId FK
        ObjectId contractId FK
        Number attempt
        Number sequence
        ObjectId senderId FK
        String senderType
        String clientMessageId
        String content
    }

    REPORT {
        ObjectId _id PK "planned"
        ObjectId orgId FK
        ObjectId reviewId FK
        String format
        Boolean masked
        Boolean expertVerified
        String fileKey
        ObjectId createdBy FK
    }

    AUDIT_EVENT {
        ObjectId _id PK
        String action
        ObjectId actorId FK
        String actorRole
        AuditTarget target "embedded: type, id, label"
        ObjectId orgId FK
        Mixed changes
    }

    NOTIFICATION {
        ObjectId _id PK "planned"
        ObjectId userId FK
        ObjectId orgId FK
        String type
        String title
        String body
        String link
        Date readAt
    }

    CONTRACT_DRAFT {
        ObjectId _id PK
        String ownerType
        ObjectId orgId FK
        ObjectId createdBy FK
        ObjectId contractId FK
        String title
        String templateCode FK
        Number templateVersion
        String templateJson
        String ourParty
        String inputJson
        String organizationJson
        String content
        String documentJson
        ObjectId[] legalSourceIds FK
        String status
        Number revision
        String notes
        String decisionNote
        ObjectId approvedBy FK
        Date approvedAt
        Date generatedAt
        String generatedByModel
        Date generationStartedAt
        Date pinnedAt
        Date deletedAt
        ObjectId deletedBy FK
    }

    DRAFT_PROPOSAL {
        ObjectId _id PK
        ObjectId orgId FK
        ObjectId draftId FK
        ObjectId createdBy FK
        String requestId
        String mode
        String reviewJson
        Number baseRevision
        String userMessage
        String selectionJson
        String referencesJson
        String legalSourcesJson
        String assistantMessage
        String changesJson
        String status
    }

    MANAGED_TEMPLATE {
        ObjectId _id PK
        String builtinKey UK
        String code
        String name
        String description
        String status
        Number revision
        Number publishedVersion
        String draftJson
        String publishedJson
        Boolean hasUnpublishedChanges
        ObjectId createdBy FK
        ObjectId updatedBy FK
    }

    PLAYBOOK_UNIT {
        ObjectId _id PK
        String kind
        String key UK "unique with kind"
        String title
        String status
        Number revision
        String draftJson
        String publishedJson
        Boolean hasUnpublishedChanges
        ObjectId createdBy FK
        ObjectId updatedBy FK
    }

    PLAYBOOK_RELEASE {
        ObjectId _id PK
        String version UK
        String status
        String definitionJson
        String notes
        ReleaseStats stats "embedded"
        ReleaseVerification verification "embedded"
        UnitRevision[] unitRevisions FK "embedded: unitId, revision"
        ObjectId publishedBy FK
        Date publishedAt
    }

    PLAYBOOK_TEST_RUN {
        ObjectId _id PK
        ObjectId createdBy FK
        String status
        String stage
        String error
        String fileName
        String mimeType
        StoredFile sourceFile "embedded"
        ObjectId sourceRunId FK
        String contractType FK
        String ourParty
        ObjectId baseReleaseId FK
        String baseVersion
        String candidateFingerprint
        String promptFingerprint
        String candidateJson
        String extractedText
        String clausesJson
        String resultJson
        Mixed summary
        Date startedAt
        Date finishedAt
        Date expiresAt
    }
```

## Entity Reference

| Entity | Source model | Group | Status | Purpose |
|--------|--------------|-------|--------|---------|
| ORGANIZATION | Organization | Organization & Accounts | Implemented | A business account; personal accounts have no organization |
| USER | User | Organization & Accounts | Implemented | Login account (email/password or Google) |
| ROLE | Role | Organization & Accounts | Implemented | Role catalog (platform, organization and personal scopes), matched by code |
| MEMBERSHIP | Membership | Organization & Accounts | Implemented | A user's membership in one organization, with role owner or staff |
| ORG_INVITATION | OrganizationInvitation | Organization & Accounts | Implemented | Email invitation to join an organization |
| PLAN | Plan | Plans & Payments | Implemented | Service plan catalog with limits and whether expert verification is included |
| SUBSCRIPTION | Subscription | Plans & Payments | Implemented | Subscription state of an organization or a personal account, with scheduled downgrade |
| SUB_PERIOD | SubscriptionPeriod | Plans & Payments | Implemented | A usage period with limits and usage counters |
| USAGE_RUN | UsageRun | Plans & Payments | Implemented | One reservation/charge of analysis, chat or drafting credits |
| TOP_UP_PACK | TopUpPack | Plans & Payments | Implemented | Catalog of extra-credit packs (analysis, chat or drafting) for personal and business accounts |
| USAGE_TOP_UP | UsageTopUp | Plans & Payments | Implemented | Ledger of top-up packs credited to one subscription period |
| PAYMENT | Payment | Plans & Payments | Implemented | Payment order via PayOS, for a plan, a top-up pack or reviewing one contract version, with an optional VAT invoice request |
| CONTRACT | Contract | Contracts & Analysis | Implemented | Contract uploaded by a user |
| CONTRACT_VER | ContractVersion | Contracts & Analysis | Implemented | One version of a contract file and its processing results |
| CLAUSE | Clause | Contracts & Analysis | Implemented | Clause segmented from the contract text by one review |
| CLAUSE_TYPE | ClauseTypeTaxonomy | Contracts & Analysis | Implemented | Catalog of 30 clause types |
| CT_PROFILE | ContractProfile | Contracts & Analysis | Implemented | Contract type configuration: parties, applicable laws, clause categories, redaction policy. Expected clauses and checks come from the active PLAYBOOK_RELEASE |
| INDUSTRY | Industry | Contracts & Analysis | Implemented | Industry catalog |
| RISK_FINDING | RiskFinding | Contracts & Analysis | Implemented | Result of one playbook check in one review of a contract version |
| REVIEW | Review | Contracts & Analysis | Implemented | One AI review run and its result snapshot |
| CHAT_MESSAGE | ChatMessage | Contracts & Analysis | Implemented | Q&A message about a contract version |
| LEGAL_SOURCE | LegalSource | Legal Knowledge | Implemented | Legal document / standard template |
| LEGAL_SOURCE_EVENT | LegalSourceEvent | Legal Knowledge | Implemented | Append-only history of changes to a legal source and who made them |
| LEGAL_CHUNK | LegalKnowledgeChunk | Legal Knowledge | Implemented | Legal text chunk (by article/clause) used to look up legal basis |
| RISK_CITATION | RiskCitation | Legal Knowledge | Implemented | Link between a risk finding and a cited legal chunk, with relevance score |
| MANAGED_TEMPLATE | ManagedTemplate | Contract Drafting | Implemented | Contract template edited by a manager (draft, published, retired); users draft from its published copy |
| CONTRACT_DRAFT | ContractDraft | Contract Drafting | Implemented | Contract drafted from a published template with AI help, approved and published as a CONTRACT |
| DRAFT_PROPOSAL | DraftAssistantProposal | Contract Drafting | Implemented | One edit suggested by the drafting assistant, applied or dismissed by the user |
| PLAYBOOK_UNIT | PlaybookUnit | Review Playbook | Implemented | One editable part of the review playbook (contract facts, one clause type or one contract type), with a draft and a published copy |
| PLAYBOOK_RELEASE | PlaybookRelease | Review Playbook | Implemented | Immutable published version of the whole playbook; exactly one is active and used by new reviews |
| PLAYBOOK_TEST_RUN | PlaybookTestRun | Review Playbook | Implemented | Manager's trial of a draft playbook on a sample contract, compared with the active release; deleted after 7 days |
| EXPERT_REVIEW | ExpertReview | Expert Review & Reporting | Implemented | Expert (lawyer) verification of one completed AI review: requested, claimed, then approved or returned |
| EXPERT_ACTION | ExpertAction | Expert Review & Reporting | Implemented | Append-only log of expert decisions on findings (confirm, adjust, reject, add, remove) with before/after snapshots |
| EXPERT_WORK_RECORD | ExpertWorkRecord | Expert Review & Reporting | Implemented | Immutable record of one finished expert attempt (approved or returned) with a snapshot of the expert's work |
| EXPERT_CHAT_MESSAGE | ExpertChatMessage | Expert Review & Reporting | Implemented | Message between the requester and the expert within one attempt of an expert review |
| REPORT | — | Expert Review & Reporting | Planned | Exported PDF/DOCX review report |
| AUDIT_EVENT | AuditEvent | Audit & Notifications | Implemented | Sensitive administrative action (accounts, templates, legal sources, playbook, members, plans, payments, password change, AI jobs): who did it, to which record, and what changed |
| NOTIFICATION | — | Audit & Notifications | Planned | In-app notification to a user |

## Notes & Assumptions

- **Types follow the mongoose models:** every entity is a MongoDB collection keyed by `ObjectId _id`; field names are the camelCase names used in code; `Number` covers both integers and decimals (VND amounts are whole numbers); `Mixed` is free-form data. A type marked `"embedded"` (e.g. `LegalBasis[]`, `ReviewResult`) is a sub-document stored inside the parent, not a separate collection.
- **Every entity has `createdAt` / `updatedAt` timestamps** — not repeated in each entity.
- **Links matched by code, not by `ObjectId`:** `CONTRACT.type` matches `CT_PROFILE.code` or one of its aliases; `CONTRACT.industry` and `ORGANIZATION.industry` match `INDUSTRY.code`; `CT_PROFILE` points to `LEGAL_SOURCE` and `CLAUSE_TYPE` via code lists; `PAYMENT.planCode`, `SUBSCRIPTION.scheduledDowngrade.planCode` and `SUB_PERIOD.plan.code` match `PLAN.code`; `PAYMENT.packCode` and `USAGE_TOP_UP.packCode` match `TOP_UP_PACK.code`; `CONTRACT_DRAFT.templateCode` matches `MANAGED_TEMPLATE.code`; `PLAYBOOK_TEST_RUN.contractType` matches `CT_PROFILE.code`; `USER.platformRole` and `MEMBERSHIP.role` match `ROLE.code`; `CONTRACT.paidReview.orderCodes` match `PAYMENT.orderCode`; `USAGE_TOP_UP.paymentReference` refers to the PAYMENT that bought the pack. These fields are marked `FK` but hold a `String` (or `Number`) code. Changing a code in a catalog entity breaks these links.
- **SUB_PERIOD snapshots the full plan details** (`plan`: code, price, limits) at grant time — changing price/limits on PLAN does not affect running periods.
- **N:N relationships drawn without a junction table:** `CT_PROFILE` with `LEGAL_SOURCE` / `CLAUSE_TYPE` is stored as code lists inside `CT_PROFILE`; `RISK_FINDING` with `LEGAL_CHUNK` is stored as `legalKnowledgeChunkIds` inside each `RISK_FINDING.legalBasis` item; `CONTRACT_DRAFT` with `LEGAL_SOURCE` is stored as `legalSourceIds`; `PLAYBOOK_RELEASE` with `PLAYBOOK_UNIT` is stored as `unitRevisions` (unit id and the revision that went into the release). Only `RISK_CITATION` is a real link entity, with an extra relevance score.
- **Embedded sub-documents:** extraction progress/quality, redaction summary and key terms on `CONTRACT_VER`; automatic classification, the paid review (`paidReview`) and its included chat counters (`reviewChat`) on `CONTRACT`; legal basis, proposed revision and latest expert decision (`verification`) on `RISK_FINDING`; finding snapshots (`before`/`after`) on `EXPERT_ACTION`; legal coverage snapshot on `CONTRACT_VER` and `REVIEW.result`; the checks behind each overall assessment point (`assessmentSources`) on `CONTRACT_VER` and `REVIEW.result`; the target of an action on `AUDIT_EVENT`; stage statuses and result snapshot on `REVIEW`; cited legal sources on `CHAT_MESSAGE`; origin (publisher, URL) on `LEGAL_SOURCE`, `RISK_CITATION` and `CHAT_MESSAGE.legalSources`; coverage, ingestion progress, uploaded parts (with cleanup, extraction and cross-check results) and replaced parts on `LEGAL_SOURCE`; address details on `ORGANIZATION`; parent headings on `LEGAL_CHUNK`; parties and industry rules on `CT_PROFILE`; scheduled downgrade on `SUBSCRIPTION`; plan snapshot on `SUB_PERIOD`; VAT invoice request (buyer details, `requestedBy` and `issuedBy` users, invoice number) on `PAYMENT`; counts and legal reference check results (`stats`, `verification`) on `PLAYBOOK_RELEASE`; the uploaded sample file on `PLAYBOOK_TEST_RUN`.
- **`CONTRACT_VER.keyTerms[].clauseId` points to `CLAUSE`** of the same version — not drawn as a separate line to keep the diagram readable.
- **`orgId` is repeated on CLAUSE, RISK_FINDING, REVIEW, CHAT_MESSAGE, USAGE_RUN, USAGE_TOP_UP, EXPERT_REVIEW, EXPERT_ACTION and DRAFT_PROPOSAL** to scope data per account; the diagram only draws the main ownership relationships.
- **Accounts and memberships:** a user belongs to at most one organization through `MEMBERSHIP` (`userId` is unique), with role `owner` or `staff`; each organization has exactly one owner. Platform staff (administrator, manager, expert) have `USER.platformRole` and no membership. A user with neither is a personal account.
- **`orgId` is the account scope key, not always an organization:** for a personal account, `orgId` on CONTRACT, SUBSCRIPTION, SUB_PERIOD, USAGE_RUN, USAGE_TOP_UP, PAYMENT, REVIEW, CLAUSE, RISK_FINDING and CHAT_MESSAGE holds the user's `_id`. `CONTRACT.ownerType`, `CONTRACT_DRAFT.ownerType` and `SUBSCRIPTION.accountType` say which one it is. The diagram draws the organization line; a personal-owner line is drawn only for SUBSCRIPTION (CONTRACT is linked to USER through `uploadedBy`). CONTRACT_DRAFT and DRAFT_PROPOSAL use `orgId = null` for personal drafts.
- **Results are stored per review:** each REVIEW writes its own CLAUSE and RISK_FINDING rows (`reviewId`), so the results of older reviews of the same version are kept. `CONTRACT_VER.segmentationReviewId`, `riskDetectionReviewId` and `summaryReviewId` name the review whose clauses, findings and summary the version currently shows. `CLAUSE.summaryKind` says whether the clause summary was written by AI and checked against the text (`ai_verified`) or is a plain excerpt (`excerpt`).
- **Two kinds of risk finding:** `clause_risk` is tied to one `CLAUSE`; `missing_clause` has no `CLAUSE` and points to the missing clause type (`expectedClauseTypeId`).
- **Expert verification:** experts are LawScan platform accounts with no `orgId`; organizations and personal accounts both send requests to one shared queue, and every request records the requester's consent to share (`consentedAt`, `consentedBy`). At most 1 `EXPERT_REVIEW` per `REVIEW`; while it is `requested` or `in_progress`, the contract cannot start or retry a review, because a new review replaces the findings. `RISK_FINDING.verification` is a copy of the latest `EXPERT_ACTION` for fast reads; `EXPERT_ACTION` keeps the full history, and its `riskFindingId` may point to a finding that a remove action deleted, which is why each action keeps snapshots. When an expert finishes an attempt, one `EXPERT_WORK_RECORD` is written per `attempt`, so reopening the request never erases or replaces the previous expert's work. The requester and the expert talk through `EXPERT_CHAT_MESSAGE`, numbered per attempt by `sequence` (the next number comes from `EXPERT_REVIEW.chatSequence`); `clientMessageId` stops a resent message from being stored twice. The expert sees the original file only when the requester allowed it (`shareOriginalFile`). Rejected findings stay stored but are left out of chat context, share summaries and the overall risk level recomputed on approval.
- **At most 1 running review per contract** (`REVIEW.activeLock`) and at most 1 reserved analysis credit per contract; **at most 1 open payment order per organization** (`PAYMENT.isOpen`); **1 subscription record per account** (`SUBSCRIPTION.orgId` is unique); **at most 1 paid review per contract** (`CONTRACT.paidReview`).
- **Each REVIEW holds exactly 1 USAGE_RUN of kind analysis**; chats also go through USAGE_RUN (kind chat), but CHAT_MESSAGE does not store a link to the charged run.
- **How credits are charged today:** an analysis run takes `units` computed from the page count of the reviewed version (`pageCount`, `versionId`) out of `SUB_PERIOD.analysisLimit`; a chat run takes 1 unit. A drafting run (kind drafting) points to CONTRACT_DRAFT through `draftId` and has no contract.
- **Paying per contract (personal accounts only):** when the plan has too few analysis units, a personal user can pay for one contract version (PAYMENT with `purpose = contract_review`, `contractId`, `versionId`, `pageCount`, `reviewUnits`). Once paid, `CONTRACT.paidReview` is set (`available`) and `CONTRACT.reviewChat.allowance` grows by the included chat questions; the next analysis run uses it instead of the plan (`USAGE_RUN.chargedToContract`, with `periodId` only for the plan units that cover the rest), moving it to `reserved` and then `consumed`. An unused paid review moves to a newer version; a longer version is topped up by an order with `topsUpPaidReview`.
- **Top-up packs:** when a period runs short, an account can buy a TOP_UP_PACK (PAYMENT with `purpose = top_up`, `packCode`, `topUpKind`, `topUpUnits`). Settlement writes one USAGE_TOP_UP (its unique `paymentReference` makes settlement run only once) and adds the units to `SUB_PERIOD.analysisBonus`, `draftingBonus` or `chatBonus`, which raise that period's limit only. `SUB_PERIOD.paidAmount` is what was actually charged for the period; an upgrade is discounted by the unused paid time.
- **Contract templates:** a MANAGED_TEMPLATE is edited by a manager as `draftJson` and released as `publishedJson`; `publishedVersion` goes up on each publish, and templates seeded from the built-in ones keep a unique `builtinKey`. A CONTRACT_DRAFT copies the published template it was made from into `templateJson`, with its `templateCode` and `templateVersion`, so later edits or retirement of the template do not change existing drafts.
- **Contract drafting:** `revision` goes up on every save so two editors cannot overwrite each other; `DRAFT_PROPOSAL.baseRevision` records which revision a suggestion was made against. An approved draft is published as a new CONTRACT (`contractId`). Deleting a draft only sets `deletedAt` / `deletedBy`.
- **RISK_CITATION keeps a copy** of `citationLabel`, `sourceTitle`, `articleRef` and `chunkText`, so a citation can be shown without loading the legal chunk.
- **OTP sessions are not collections:** email verification and password reset codes are kept in Redis with an expiry time, so they do not appear in this ERD.
- **Not included in the ERD:** hashed passwords/tokens (`passwordHash`, `tokenHash`, `generationToken`), the avatar storage id (`avatarPublicId`), the `embedding` vector of legal chunks, the text signature used to match versions (`textSignature`, `textSignatureVersion`), and the raw `result` stored on USAGE_RUN.
- **Encrypted fields:** contract text and personal content (e.g. `CONTRACT_VER.extractedText`, `CLAUSE.text`, `CHAT_MESSAGE.content`, draft content, `EXPERT_WORK_RECORD.workspaceJson`, `PLAYBOOK_TEST_RUN.extractedText`, `clausesJson` and `resultJson`) are stored encrypted; the ERD shows them as `String`.
- **Planned entities** (REPORT, NOTIFICATION; marked `"planned"` on their `_id`) are not in code yet — their attributes are a proposed design covering report export and notifications from the project scope.
- **Audit log:** AUDIT_EVENT is append-only and written only for sensitive administrative actions. `actorId` is empty for events with no signed-in person (e.g. a payOS webhook, `actorRole = system`); `target.id` is a string so it can name any kind of record; `changes` holds only the changed fields worth reviewing, never secrets or document text. Ordinary reads and AI runs are not audited here (AI runs are traced through USAGE_RUN and REVIEW).
- **Expert-added findings:** when a lawyer adds a missed risk (`EXPERT_ACTION.action = add`), a new RISK_FINDING is created with `detectedBy = expert`.
- **Legal source history:** every change to a LEGAL_SOURCE (create, append part, update, status change, resume ingestion, re-parse, replace content, delete) appends a LEGAL_SOURCE_EVENT with the actor and their role. The event keeps `code` and `title` so the history still reads after the source is deleted.
- **Review playbook:** the checks a review runs are data managed by the platform manager, shared by every account. A manager edits PLAYBOOK_UNIT drafts (`draftJson`; `revision` goes up on each save) and publishes them together as a new PLAYBOOK_RELEASE, which stores the whole playbook as `definitionJson` and never changes afterwards. Only one release is `active` (partial unique index); publishing or rolling back makes the previous one `superseded`. Publishing is blocked while a cited article is unverified, and `verification` is re-checked when legal sources change.
- **Pinned playbook per review:** `REVIEW.playbookReleaseId` records the release a review ran on, and each RISK_FINDING copies it with `playbookVersion`, so a rollback or a new release never changes old results. `CONTRACT_VER.checkCoverage` also stores the release id (not drawn as a line). Reviews made before the playbook moved to the database have no release id.
- **Playbook test runs:** a PLAYBOOK_TEST_RUN runs a draft (`candidateJson`) and the base release (`baseReleaseId`) on one sample contract and stores the differences in `resultJson` and `summary`. A prompt change can be published only after a completed run with the same `promptFingerprint`. `sourceRunId` reuses the text and clauses of an earlier run; `expiresAt` (TTL index) deletes a run after 7 days.
