---
type: srs-erd
feature: core-data-model
updated: 2026-12-28
---

# core-data-model — Entity Relationship Diagram

> Scope: full data model of AI Contract Review — 33 entities (one per MongoDB collection), 9 business groups

## Diagram

```mermaid
erDiagram
    ROLE |o--o{ USER : ""
    ROLE ||--o{ MEMBERSHIP : ""
    USER ||--o| MEMBERSHIP : ""
    ORGANIZATION ||--o{ MEMBERSHIP : ""
    USER |o--o{ MEMBERSHIP : ""
    ORGANIZATION |o--o{ USER : ""
    ORGANIZATION ||--o{ ORG_INVITATION : ""
    USER ||--o{ ORG_INVITATION : ""
    USER |o--o{ ORG_INVITATION : ""
    ORGANIZATION |o--o| SUBSCRIPTION : ""
    USER |o--o| SUBSCRIPTION : ""
    PLAN |o--o{ SUBSCRIPTION : ""
    ORGANIZATION ||--o{ SUB_PERIOD : ""
    PLAN |o--o{ SUB_PERIOD : ""
    ORGANIZATION ||--o{ PAYMENT : ""
    USER ||--o{ PAYMENT : ""
    PLAN |o--o{ PAYMENT : ""
    PAYMENT |o--o| SUB_PERIOD : ""
    CONTRACT |o--o{ PAYMENT : ""
    CONTRACT_VER |o--o{ PAYMENT : ""
    TOP_UP_PACK |o--o{ PAYMENT : ""
    SUB_PERIOD |o--o{ USAGE_RUN : ""
    ORGANIZATION ||--o{ USAGE_RUN : ""
    USER ||--o{ USAGE_RUN : ""
    CONTRACT |o--o{ USAGE_RUN : ""
    CONTRACT_VER |o--o{ USAGE_RUN : ""
    ORGANIZATION |o--o{ CONTRACT : ""
    USER ||--o{ CONTRACT : ""
    CT_PROFILE ||--o{ CONTRACT : ""
    CONTRACT ||--o{ CONTRACT_VER : ""
    REVIEW |o--o{ CONTRACT_VER : ""
    USER ||--o{ CONTRACT_VER : ""
    CONTRACT_VER ||--o{ CLAUSE : ""
    REVIEW ||--o{ CLAUSE : ""
    CONTRACT_VER ||--o{ RISK_FINDING : ""
    REVIEW ||--o{ RISK_FINDING : ""
    CLAUSE |o--o{ RISK_FINDING : ""
    CONTRACT ||--o{ REVIEW : ""
    CONTRACT_VER ||--o{ REVIEW : ""
    USER ||--o{ REVIEW : ""
    USAGE_RUN ||--o| REVIEW : ""
    PLAYBOOK_RELEASE |o--o{ REVIEW : ""
    PLAYBOOK_RELEASE |o--o{ RISK_FINDING : ""
    PLAYBOOK_RELEASE }o--o{ PLAYBOOK_UNIT : ""
    PLAYBOOK_RELEASE ||--o{ PLAYBOOK_TEST_RUN : ""
    PLAYBOOK_TEST_RUN |o--o{ PLAYBOOK_TEST_RUN : ""
    USER |o--o{ PLAYBOOK_UNIT : ""
    USER |o--o{ PLAYBOOK_RELEASE : ""
    USER ||--o{ PLAYBOOK_TEST_RUN : ""
    USER |o--o{ LEGAL_SOURCE : ""
    CONTRACT_VER ||--o{ CHAT_MESSAGE : ""
    USER ||--o{ CHAT_MESSAGE : ""
    CHAT_MESSAGE }o--o{ LEGAL_CHUNK : ""
    CT_PROFILE }o--o{ LEGAL_SOURCE : ""
    LEGAL_SOURCE ||--o{ LEGAL_CHUNK : ""
    RISK_FINDING }o--o{ LEGAL_CHUNK : ""
    ORGANIZATION |o--o{ AUDIT_EVENT : ""
    USER |o--o{ AUDIT_EVENT : ""
    REVIEW ||--o| EXPERT_REVIEW : ""
    USER ||--o{ EXPERT_REVIEW : ""
    EXPERT_REVIEW ||--o{ EXPERT_WORK_RECORD : ""
    REVIEW ||--o{ EXPERT_WORK_RECORD : ""
    CONTRACT ||--o{ EXPERT_WORK_RECORD : ""
    USER ||--o{ EXPERT_WORK_RECORD : ""
    EXPERT_REVIEW ||--o{ EXPERT_FEEDBACK : ""
    REVIEW ||--o{ EXPERT_FEEDBACK : ""
    CONTRACT ||--o{ EXPERT_FEEDBACK : ""
    USER ||--o{ EXPERT_FEEDBACK : ""
    EXPERT_REVIEW ||--o{ EXPERT_MEETING : ""
    REVIEW ||--o{ EXPERT_MEETING : ""
    CONTRACT ||--o{ EXPERT_MEETING : ""
    USER ||--o{ EXPERT_MEETING : ""
    EXPERT_MEETING }o--o{ RISK_FINDING : ""
    USER ||--o| EXPERT_SCHEDULE : ""
    ORGANIZATION |o--o{ CONTRACT_DRAFT : ""
    USER ||--o{ CONTRACT_DRAFT : ""
    CONTRACT_DRAFT |o--o| CONTRACT : ""
    CONTRACT_DRAFT |o--o{ USAGE_RUN : ""
    CONTRACT_DRAFT }o--o{ LEGAL_SOURCE : ""
    CONTRACT_DRAFT ||--o{ DRAFT_PROPOSAL : ""
    USER ||--o{ DRAFT_PROPOSAL : ""
    MANAGED_TEMPLATE |o--o{ CONTRACT_DRAFT : ""
    USER |o--o{ MANAGED_TEMPLATE : ""

    ORGANIZATION {
        ObjectId _id PK
        String name
        String nameKey UK
        String taxCode
        String taxCodeKey UK
        String address
        AddressDetails addressDetails "embedded"
        String industry
        String accountDomain UK
        OrgVerification verification "embedded"
        Date trialStartedAt
        ReviewPolicy reviewPolicy "embedded"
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
        String accountType
        Number permissionsVersion
        Number authVersion
        Date emailVerifiedAt
        String googleSubject UK
        String[] blockedTaxCodes
        ObjectId managedByOrgId FK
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
        Boolean isActive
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
        PlanSnapshot plan FK "embedded copy of PLAN or the trial"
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
        TopUpCredit topUpCredit "embedded: periodId, units, creditedAt"
        InvoiceRequest invoiceRequest "embedded"
        String fulfillmentError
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
        String industry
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
        LlmResponse[] llmResponses "embedded"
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
        String clauseType "clause category code"
        String summary
        String summaryKind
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
        String[] clauseCategories "clause category codes"
        String[] redactionPolicy
    }

    RISK_FINDING {
        ObjectId _id PK
        ObjectId contractVersionId FK
        ObjectId reviewId FK
        ObjectId orgId FK
        ObjectId clauseId FK
        String expectedClauseType "clause category code"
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
        RiskCitation[] citations "embedded"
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
        PolicySnapshot policySnapshot "embedded"
        String industry
        String aiModel
        String error
        String errorCode
        Boolean cancelRequested
        Date startedAt
        Date finishedAt
        ReviewResult result "embedded"
        CriterionResult[] criteria "embedded"
    }

    PLAYBOOK_UNIT {
        ObjectId _id PK
        String kind
        String key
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
        UnitRevision[] unitRevisions "embedded"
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
        String contractType
        String ourParty
        String industry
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
        String[] contractTypes FK
        LegalCoverage coverage "embedded"
        LegalIngestion ingestion "embedded"
        LegalSourcePart[] parts "embedded"
        LegalSourcePart[] previousParts "embedded"
        ObjectId createdBy FK
        ObjectId updatedBy FK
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
        ExpertAction[] actions "embedded"
        ExpertChatMessage[] messages "embedded"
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

    EXPERT_FEEDBACK {
        ObjectId _id PK
        ObjectId expertReviewId FK
        ObjectId reviewId FK
        ObjectId contractId FK
        Number attempt
        ObjectId expertId FK
        ObjectId requestedBy FK
        String result
        Number rating
        String comment
    }

    EXPERT_MEETING {
        ObjectId _id PK
        ObjectId expertReviewId FK
        ObjectId reviewId FK
        ObjectId contractId FK
        Number attempt
        ObjectId requestedBy FK
        ObjectId expertId FK
        String status
        String question
        Date[] slots
        Boolean fromSchedule
        Date startsAt
        String link
        String minutes
        ObjectId[] findingIds FK
        String closeReason
        String closedBy
    }

    EXPERT_SCHEDULE {
        ObjectId _id PK
        ObjectId expertId FK, UK
        WeeklyRange[] weekly "embedded"
        DateRanges[] dates "embedded"
    }

    AUDIT_EVENT {
        ObjectId _id PK
        String action
        ObjectId actorId FK
        String actorRole
        AuditTarget target "embedded: type, id, code, label"
        ObjectId orgId FK
        Mixed changes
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
        String source
        Number recognitionRuns
        Boolean recognitionCharged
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

    AI_RECORD {
        ObjectId _id PK
        String kind "usage, key or setting"
        String day "usage"
        String model "usage"
        String feature "usage"
        Number calls "usage"
        Number inputTokens "usage"
        Number outputTokens "usage"
        Number costUsd "usage"
        String fingerprint "key"
        String last4 "key"
        String state "key"
        String message "key"
        Date seenAt "key"
        Number monthlyBudgetVnd "setting"
    }
```

## Entity Reference

| Entity | Source model | Group | Status | Purpose |
|--------|--------------|-------|--------|---------|
| ORGANIZATION | Organization | Organization & Accounts | Implemented | A business account, with its business license check and its own review policy; personal accounts have no organization |
| USER | User | Organization & Accounts | Implemented | Login account (email/password, Google, or an internal account created by an organization owner) |
| ROLE | Role | Organization & Accounts | Implemented | Role catalog (platform, organization and personal scopes), matched by code |
| MEMBERSHIP | Membership | Organization & Accounts | Implemented | A user's membership in one organization, with role owner or staff |
| ORG_INVITATION | OrganizationInvitation | Organization & Accounts | Implemented | Email invitation to join an organization |
| PLAN | Plan | Plans & Payments | Implemented | Plans that can be bought, with their limits; managers can add plans and take them off sale |
| SUBSCRIPTION | Subscription | Plans & Payments | Implemented | Subscription state of an organization or a personal account, with scheduled downgrade |
| SUB_PERIOD | SubscriptionPeriod | Plans & Payments | Implemented | A usage period with limits and usage counters |
| USAGE_RUN | UsageRun | Plans & Payments | Implemented | One reservation/charge of analysis, chat or drafting credits |
| TOP_UP_PACK | TopUpPack | Plans & Payments | Implemented | Catalog of extra-credit packs (analysis, chat or drafting) for personal and business accounts |
| PAYMENT | Payment | Plans & Payments | Implemented | Payment order via PayOS, for a plan, a top-up pack or reviewing one contract version; also records the top-up credited and any VAT invoice request |
| CONTRACT | Contract | Contracts & Analysis | Implemented | Contract uploaded by a user |
| CONTRACT_VER | ContractVersion | Contracts & Analysis | Implemented | One version of a contract file and its processing results |
| CLAUSE | Clause | Contracts & Analysis | Implemented | Clause segmented from the contract text by one review |
| CT_PROFILE | ContractProfile | Contracts & Analysis | Implemented | Contract type configuration: parties, applicable laws, clause categories, redaction policy |
| RISK_FINDING | RiskFinding | Contracts & Analysis | Implemented | Risk detected by one review of a contract version, with its legal citations |
| REVIEW | Review | Contracts & Analysis | Implemented | One AI review run and its result snapshot |
| CHAT_MESSAGE | ChatMessage | Contracts & Analysis | Implemented | Q&A message about a contract version |
| PLAYBOOK_UNIT | PlaybookUnit | Review Playbook | Implemented | One part of the review playbook (facts, a clause playbook or a contract playbook) edited by a manager |
| PLAYBOOK_RELEASE | PlaybookRelease | Review Playbook | Implemented | A published version of the whole playbook; exactly one is active |
| PLAYBOOK_TEST_RUN | PlaybookTestRun | Review Playbook | Implemented | Trial run of the playbook draft against the active release on a sample contract; deleted when it expires |
| LEGAL_SOURCE | LegalSource | Legal Knowledge | Implemented | Legal document / standard template |
| LEGAL_CHUNK | LegalKnowledgeChunk | Legal Knowledge | Implemented | Legal text chunk (by article/clause) used to look up legal basis |
| MANAGED_TEMPLATE | ManagedTemplate | Contract Drafting | Implemented | Contract template edited by a manager (draft, published, retired); users draft from its published copy |
| CONTRACT_DRAFT | ContractDraft | Contract Drafting | Implemented | Contract drafted from a published template or an uploaded file with AI help, approved and published as a CONTRACT |
| DRAFT_PROPOSAL | DraftAssistantProposal | Contract Drafting | Implemented | One edit suggested by the drafting assistant, applied or dismissed by the user |
| EXPERT_REVIEW | ExpertReview | Expert Review | Implemented | Expert (lawyer) verification of one completed AI review: requested, claimed, then approved or returned; holds the expert's decisions and the requester–expert chat |
| EXPERT_WORK_RECORD | ExpertWorkRecord | Expert Review | Implemented | Immutable record of one finished expert attempt (approved or returned) with a snapshot of the expert's work |
| EXPERT_FEEDBACK | ExpertFeedback | Expert Review | Implemented | The requester's rating (1–5) and comment on one finished expert attempt |
| EXPERT_MEETING | ExpertMeeting | Expert Review | Implemented | Online meeting between the requester and the expert of one attempt: proposed times, confirmed time, link and minutes |
| EXPERT_SCHEDULE | ExpertSchedule | Expert Review | Implemented | When an expert can meet requesters: weekly hours and exceptions by date |
| AUDIT_EVENT | AuditEvent | Audit | Implemented | Sensitive administrative action (accounts, templates, legal sources, playbook, members, plans, payments, password change, AI jobs) or main action of an organization's members (contracts, reviews, drafts, expert requests): who did it, to which record, and what changed |
| AI_RECORD | AiRecord (AiTokenUsage, AiKeyStatus, AiSetting) | AI Operations | Implemented | Running of AI on the platform: tokens and cost per day, state of each API key, and the monthly budget |

## Notes & Assumptions

- **Types follow the mongoose models:** every entity is a MongoDB collection keyed by `ObjectId _id`; field names are the camelCase names used in code; `Number` covers both integers and decimals (VND amounts are whole numbers); `Mixed` is free-form data. A type marked `"embedded"` (e.g. `LegalBasis[]`, `ReviewResult`) is a sub-document stored inside the parent, not a separate collection.
- **Every entity has `createdAt` / `updatedAt` timestamps** (AUDIT_EVENT only `createdAt`) — not repeated in each entity.
- **Fixed lists kept in code, not in the database:** the 30 clause categories (`CLAUSE.clauseType`, `RISK_FINDING.expectedClauseType`, `CT_PROFILE.clauseCategories`) and the industries (`CONTRACT.industry`, `ORGANIZATION.industry`, `REVIEW.industry`, `PLAYBOOK_TEST_RUN.industry`) are code values checked against lists in the backend, so there is no clause type or industry collection.
- **Links matched by code, not by `ObjectId`:** `CONTRACT.type` matches `CT_PROFILE.code` or one of its aliases; `CT_PROFILE.legalSourceCodes` match `LEGAL_SOURCE.code`; `LEGAL_SOURCE.contractTypes` match `CT_PROFILE.code`; `PAYMENT.planCode` and `SUBSCRIPTION.scheduledDowngrade.planCode` match `PLAN.code`; `SUB_PERIOD.plan.code` matches `PLAN.code`, except `business_trial`, which exists only in code; `PAYMENT.packCode` matches `TOP_UP_PACK.code`; `CONTRACT_DRAFT.templateCode` matches `MANAGED_TEMPLATE.code`; `USER.platformRole` and `MEMBERSHIP.role` match `ROLE.code`; `CONTRACT.paidReview.orderCodes` match `PAYMENT.orderCode`; `SUB_PERIOD.paymentReference` refers to the PAYMENT that paid the period. These fields are marked `FK` but hold a `String` (or `Number`) code. Changing a code in a catalog entity breaks these links.
- **SUB_PERIOD snapshots the full plan details** (`plan`: code, price, limits) at grant time — changing price/limits on PLAN does not affect running periods.
- **Plans and the trial:** managers can create plans with their own codes and take a plan off sale (`PLAN.isActive = false`); an inactive plan cannot be bought or chosen for a downgrade, but periods already paid keep it until they end. `PLAN.expertSupport` says whether accounts on the plan can ask a lawyer to verify a review. The 7-day business trial is a fixed policy in code, not a PLAN row: it is granted as a SUB_PERIOD (plan code `business_trial`, key `trial:<userId>`), once per owner, and is never sold or listed. It starts when a manager first approves the organization's business license (`ORGANIZATION.trialStartedAt`).
- **N:N relationships drawn without a junction table:** `CT_PROFILE` with `LEGAL_SOURCE` is stored as code lists on both sides (`CT_PROFILE.legalSourceCodes`, `LEGAL_SOURCE.contractTypes`); `RISK_FINDING` with `LEGAL_CHUNK` is stored as `legalKnowledgeChunkIds` inside each `RISK_FINDING.legalBasis` item and as `legalKnowledgeChunkId` inside each `RISK_FINDING.citations` item; `CHAT_MESSAGE` with `LEGAL_CHUNK` is stored in `legalSources`; `CONTRACT_DRAFT` with `LEGAL_SOURCE` is stored as `legalSourceIds`; `PLAYBOOK_RELEASE` with `PLAYBOOK_UNIT` is stored as `unitRevisions` (unit id and revision); `EXPERT_MEETING` with `RISK_FINDING` is stored as `findingIds`. There is no junction collection.
- **Embedded sub-documents:** extraction progress/quality, redaction summary, key terms and the stored Gemini answers (`llmResponses`) on `CONTRACT_VER`; automatic classification, the paid review (`paidReview`) and its included chat counters (`reviewChat`) on `CONTRACT`; legal basis, citations, proposed revision and latest expert decision (`verification`) on `RISK_FINDING`; expert decisions (`actions`, with `before`/`after` finding snapshots) and the requester–expert chat (`messages`) on `EXPERT_REVIEW`; the top-up credit (`topUpCredit`) and VAT invoice request (`invoiceRequest`) on `PAYMENT`; legal coverage snapshot on `CONTRACT_VER` and `REVIEW.result`; the checks behind each overall assessment point (`assessmentSources`) on `CONTRACT_VER` and `REVIEW.result`; the target of an action on `AUDIT_EVENT`; stage statuses and result snapshot on `REVIEW`; cited legal sources on `CHAT_MESSAGE`; origin (publisher, URL) on `LEGAL_SOURCE`, `RISK_FINDING.citations` and `CHAT_MESSAGE.legalSources`; coverage, ingestion progress, uploaded parts (with cleanup, extraction and cross-check results) and replaced parts on `LEGAL_SOURCE`; address details, business license check (`verification`) and review policy (`reviewPolicy`) on `ORGANIZATION`; the policy rules applied (`policySnapshot`) and the result of each criterion (`criteria`) on `REVIEW`; weekly hours and dates on `EXPERT_SCHEDULE`; parent headings on `LEGAL_CHUNK`; parties on `CT_PROFILE`; scheduled downgrade on `SUBSCRIPTION`; plan snapshot on `SUB_PERIOD`; stats, legal reference check and unit revisions on `PLAYBOOK_RELEASE`; the uploaded sample file on `PLAYBOOK_TEST_RUN`.
- **`CONTRACT_VER.keyTerms[].clauseId` points to `CLAUSE`** of the same version — not drawn as a separate line to keep the diagram readable.
- **`orgId` is repeated on CLAUSE, RISK_FINDING, REVIEW, CHAT_MESSAGE, USAGE_RUN, EXPERT_REVIEW and DRAFT_PROPOSAL** to scope data per account; the diagram only draws the main ownership relationships.
- **Accounts and memberships:** a user belongs to at most one organization through `MEMBERSHIP` (`userId` is unique), with role `owner` or `staff`; each organization has exactly one owner. Platform staff (administrator, manager, expert) have `USER.platformRole` and no membership. A user with neither is a personal account. `USER.accountType` is chosen once at sign-up: a personal account never creates an organization, and an organization account finishes onboarding only by creating one.
- **Internal member accounts:** an owner can create staff accounts directly, with a login of the form `<username>@<accountDomain>.lawscan.local` (`ORGANIZATION.accountDomain` is unique). Such a user has `managedByOrgId` set (the line from ORGANIZATION to USER); they sign in with the password the owner gives them, and can change it in their profile or ask the owner to reset it.
- **`orgId` is the account scope key, not always an organization:** for a personal account, `orgId` on CONTRACT, SUBSCRIPTION, SUB_PERIOD, USAGE_RUN, PAYMENT, REVIEW, CLAUSE, RISK_FINDING and CHAT_MESSAGE holds the user's `_id`. `CONTRACT.ownerType`, `CONTRACT_DRAFT.ownerType` and `SUBSCRIPTION.accountType` say which one it is. The diagram draws the organization line; a personal-owner line is drawn only for SUBSCRIPTION (CONTRACT is linked to USER through `uploadedBy`). CONTRACT_DRAFT and DRAFT_PROPOSAL use `orgId = null` for personal drafts.
- **Results are stored per review:** each REVIEW writes its own CLAUSE and RISK_FINDING rows (`reviewId`), so the results of older reviews of the same version are kept. `CONTRACT_VER.segmentationReviewId`, `riskDetectionReviewId` and `summaryReviewId` name the review whose clauses, findings and summary the version currently shows. `CLAUSE.summaryKind` says whether the clause summary was written by AI and checked against the text (`ai_verified`) or is a plain excerpt (`excerpt`).
- **Repeatable reviews:** `CONTRACT_VER.llmResponses` keeps the Gemini answers used for that version (at most 100, keyed by the request), so reviewing the same version again gives the same result.
- **Three kinds of risk finding:** `clause_risk` is tied to one `CLAUSE`; `missing_clause` has no `CLAUSE` and names the missing clause category (`expectedClauseType`); `referral` is a point the playbook says a lawyer should look at, and becomes `clause_risk` or `missing_clause` once an expert confirms it.
- **Review playbook:** a manager edits the playbook as PLAYBOOK_UNITs (kind `facts`, `clause` or `contract`, unique by `kind` + `key`) in `draftJson`; publishing checks the draft and writes a new PLAYBOOK_RELEASE holding the full definition (`definitionJson`), counts (`stats`) and the unit revisions it was built from. Exactly one release is `active` (the others are `superseded`), and a manager can roll back by activating an older one. Each REVIEW, its RISK_FINDINGs and `CONTRACT_VER.checkCoverage` record the `playbookReleaseId` they used. `PLAYBOOK_RELEASE.verification` records the latest check of the legal articles the release cites, run again when legal sources change.
- **Playbook test runs:** a manager can try the draft playbook on a sample contract before publishing; the run compares the draft with the active release (`baseReleaseId`) and stores both results. `sourceRunId` reuses the text already read by an earlier run instead of uploading the file again. Runs are deleted automatically at `expiresAt`.
- **Expert verification:** experts are LawScan platform accounts with no `orgId`; organizations and personal accounts both send requests to one shared queue, and every request records the requester's consent to share (`consentedAt`, `consentedBy`). At most 1 `EXPERT_REVIEW` per `REVIEW`; while it is `requested` or `in_progress`, the contract cannot start or retry a review, because a new review replaces the findings. `RISK_FINDING.verification` is a copy of the latest expert decision for fast reads; `EXPERT_REVIEW.actions` keeps the full history (confirm, adjust, reject, add, remove), and an action's `riskFindingId` may point to a finding that a remove action deleted, which is why each action keeps snapshots. When an expert finishes an attempt, one `EXPERT_WORK_RECORD` is written per `attempt`, so reopening the request never erases or replaces the previous expert's work. The requester and the expert talk through `EXPERT_REVIEW.messages`, numbered per attempt by `sequence` (the next number comes from `EXPERT_REVIEW.chatSequence`); `clientMessageId` stops a resent message from being stored twice. The expert sees the original file only when the requester allowed it (`shareOriginalFile`). Rejected findings stay stored but are left out of chat context, share summaries and the issue counts (`CONTRACT_VER.issueCounts`) recomputed on approval.
- **At most 1 running review per contract** (`REVIEW.activeLock`) and at most 1 reserved analysis credit per contract; **at most 1 open payment order per organization** (`PAYMENT.isOpen`); **1 subscription record per account** (`SUBSCRIPTION.orgId` is unique); **at most 1 paid review per contract** (`CONTRACT.paidReview`).
- **Each REVIEW holds exactly 1 USAGE_RUN of kind analysis**; chats also go through USAGE_RUN (kind chat), but CHAT_MESSAGE does not store a link to the charged run.
- **How credits are charged today:** an analysis run takes `units` computed from the page count of the reviewed version (`pageCount`, `versionId`) out of `SUB_PERIOD.analysisLimit`; a chat run takes 1 unit. A drafting run (kind drafting) points to CONTRACT_DRAFT through `draftId` and has no contract.
- **Paying per contract (personal accounts only):** when the plan has too few analysis units, a personal user can pay for one contract version (PAYMENT with `purpose = contract_review`, `contractId`, `versionId`, `pageCount`, `reviewUnits`). Once paid, `CONTRACT.paidReview` is set (`available`) and `CONTRACT.reviewChat.allowance` grows by the included chat questions; the next analysis run uses it instead of the plan (`USAGE_RUN.chargedToContract`, with `periodId` only for the plan units that cover the rest), moving it to `reserved` and then `consumed`. An unused paid review moves to a newer version; a longer version is topped up by an order with `topsUpPaidReview`.
- **Top-up packs:** when a period runs short, an account on a paid plan can buy a TOP_UP_PACK (PAYMENT with `purpose = top_up`, `packCode`, `topUpKind`, `topUpUnits`). Settlement adds the units to `SUB_PERIOD.analysisBonus`, `draftingBonus` or `chatBonus`, which raise that period's limit only, and records it on the payment (`PAYMENT.topUpCredit`: period, units, time); because it is recorded once, settlement runs only once. `SUB_PERIOD.paidAmount` is what was actually charged for the period; an upgrade is discounted by the unused paid time.
- **VAT invoices:** an owner can ask for a VAT invoice on a paid order; `PAYMENT.invoiceRequest` keeps the buyer details at that time, and LawScan records the invoice number when it issues the invoice.
- **Contract templates:** a MANAGED_TEMPLATE is edited by a manager as `draftJson` and released as `publishedJson`; `publishedVersion` goes up on each publish, and templates seeded from the built-in ones keep a unique `builtinKey`. A CONTRACT_DRAFT copies the published template it was made from into `templateJson`, with its `templateCode` and `templateVersion`, so later edits or retirement of the template do not change existing drafts.
- **Contract drafting:** `revision` goes up on every save so two editors cannot overwrite each other; `DRAFT_PROPOSAL.baseRevision` records which revision a suggestion was made against. `CONTRACT_DRAFT.source` says whether the draft was filled from a template or its text came from an uploaded file (then only the template fields placed in it are required). AI field recognition charges one drafting unit for the first run that fills something (`recognitionCharged`), then allows a limited number of free reruns (`recognitionRuns`). An approved draft is published as a new CONTRACT (`contractId`). Deleting a draft only sets `deletedAt` / `deletedBy`.
- **RISK_FINDING.citations keeps a copy** of `citationLabel`, `sourceTitle`, `articleRef` and `chunkText`, so a citation can be shown without loading the legal chunk.
- **OTP sessions are not collections:** email verification and password reset codes are kept in Redis with an expiry time, so they do not appear in this ERD.
- **Not included in the ERD:** hashed passwords/tokens (`passwordHash`, `tokenHash`, `generationToken`), the avatar storage id (`avatarPublicId`), the `embedding` vector of legal chunks, the text signature used to match versions (`textSignature`, `textSignatureVersion`), and the raw `result` stored on USAGE_RUN.
- **Encrypted fields:** contract text and personal content (e.g. `CONTRACT_VER.extractedText`, `CLAUSE.text`, `CHAT_MESSAGE.content`, draft content, `EXPERT_WORK_RECORD.workspaceJson`, `EXPERT_FEEDBACK.comment`, the question, link, minutes and close reason of `EXPERT_MEETING`, the text and results of `PLAYBOOK_TEST_RUN`) are stored encrypted; the ERD shows them as `String`.
- **Audit log:** AUDIT_EVENT is append-only and written for sensitive administrative actions and for the main actions of organization members (upload or delete a contract, start or cancel a review, work on a draft, ask for an expert), which the owner sees as the activity log. `actorId` is empty for events with no signed-in person (e.g. a payOS webhook, `actorRole = system`); `target.id` is a string so it can name any kind of record; `changes` holds only the changed fields worth reviewing, never secrets or document text. Ordinary reads are not audited, and the units an AI run uses are traced through USAGE_RUN.
- **Expert-added findings:** when a lawyer adds a missed risk (an `add` action in `EXPERT_REVIEW.actions`), a new RISK_FINDING is created with `detectedBy = expert`.
- **Legal source history:** every change to a LEGAL_SOURCE (create, append part, update, status change, resume ingestion, re-parse, replace content, delete) is written to AUDIT_EVENT with a `legal_source.*` action, the actor and their role. `target.code` and `target.label` keep the source's code and title so the history still reads after the source is deleted.
- **Playbook history:** changes to playbook units, publishing, activating a release and test runs are written to AUDIT_EVENT with `playbook.*` actions.
- **Business license check:** an owner sends the business license and a manager approves or rejects it (`ORGANIZATION.verification`: status, file, who and when, reason). Without approval the organization cannot make a first plan purchase or use AI; a plan already paid for stays usable and can still be renewed or upgraded. `nameKey` and `taxCodeKey` are the normalized name and tax code, unique across organizations; `verification.taxCode` is set only while approved. When a manager takes a tax code back, it is added to the owner's `USER.blockedTaxCodes` so that owner cannot register it again.
- **Organization review policy:** `ORGANIZATION.reviewPolicy` holds the organization's own rules by contract type; `revision` goes up on every save. A REVIEW keeps the rules it used in `policySnapshot`, so later policy changes do not alter past results. `REVIEW.criteria` lists the result of every criterion from the playbook, the document checks and the organization's policy, and is used to compare versions.
- **Expert ratings:** at most 1 EXPERT_FEEDBACK per finished attempt (`expertReviewId` + `attempt`), written by the requester and editable for 7 days. When the contract is deleted, the rating is kept and its comment is removed.
- **Expert meetings:** an EXPERT_MEETING belongs to one attempt; the two sides offer times (`slots`) until one is confirmed (`startsAt`), and an expert cannot have two confirmed meetings with the same start. `fromSchedule` marks a time picked from the EXPERT_SCHEDULE. An open meeting must be settled before the expert can approve. Meetings are deleted with their contract.
- **AI operations:** AI_RECORD is one collection with three kinds of rows told apart by `kind`: `usage` (one row per Vietnam day, model and feature, with the cost at that day's price), `key` (last known state of an API key, stored only as a hash and its last characters) and `setting` (a single row with the monthly budget). The comment on each field names the kind it belongs to. It has no link to other entities.
