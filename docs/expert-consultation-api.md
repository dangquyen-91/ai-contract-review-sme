# Expert consultation: text chat

Backend implementation follows `routes -> controllers -> services/review -> models`,
with Zod validation in `validations/expertChat.validation.ts`. It is separate from
AI Q&A and does not call Gemini, reserve AI credits, or charge for appointments.

## Access and lifecycle

- Only the request's sender (Owner, Staff, or personal User) and its assigned Expert
  can access the conversation. Other organization members, Owners who did not send
  the request, Administrators and Managers have no implicit access.
- Organization participants must still be in the owning workspace. Personal
  conversations use the personal account ID as the scope key.
- Sending is enabled only after an Expert accepts the request (`in_progress`).
  Requested, approved, returned and historical attempts are read-only.
- Reopening a returned request creates a new attempt. Its chat is separate from
  previous attempts. Historical attempts can be read by their original participants
  using the existing archived expert-work records, subject to workspace access.
- Messages are plain text, limited to 2,000 characters, encrypted at rest using the
  existing field-encryption utility. Clients must render them as text, not HTML.
  The storage prefix `enc:v1:` is reserved and cannot start message content.
- Deleting a contract also deletes its expert-chat messages.

## List and poll messages

`GET /api/v1/reviews/:reviewId/verification/messages`

Requires Bearer authentication. Query parameters:

| Parameter | Meaning |
| --- | --- |
| `attempt` | Optional positive integer; defaults to the current verification attempt. |
| `limit` | Page size, default 30, maximum 100. |
| `before` | Message ObjectId; load older messages. |
| `after` | Message ObjectId; poll for newer messages. Mutually exclusive with `before`. |

Without a cursor, returns the latest page. Every page is ordered oldest first.
Success envelope: `{ success: true, data: { attempt, status, canSend, items,
hasMore, nextBefore, nextAfter } }`. Each item contains `id`, `attempt`,
`senderId`, `senderType` (`requester` or `expert`), `clientMessageId`, `content`,
and `createdAt`. `senderName` contains the sender's current display name (or null
when unavailable); no email or other profile fields are included. Responses use
`Cache-Control: no-store`.

FE can poll with `after=nextAfter`, append/deduplicate by `id`, and retain its
last cursor when an empty page returns null. If `hasMore` is true during polling,
fetch the next page immediately. Use `before=nextBefore` to load older history.
No WebSocket, presence, read receipts, attachments or SSE are included in this phase.

## Send a message

`POST /api/v1/reviews/:reviewId/verification/messages`

```json
{
  "attempt": 1,
  "clientMessageId": "b5d59875-783a-4912-8fb2-a7b4dfbf78ce",
  "content": "Nhờ chuyên gia giải thích điều khoản thanh toán."
}
```

Use the attempt returned by GET. Generate one UUID per message and reuse the same
UUID and content when retrying a lost response. Sender identity and role are
derived exclusively from authentication; extra body properties are rejected.

- `201`: `{ success: true, data: { message, replayed: false } }`.
- `200`: same sender, attempt, UUID and content already saved; `replayed: true`.
- `400`: invalid IDs, cursor, length, attempt, UUID or body fields.
- `401/403`: unauthenticated/stale session or unsupported role.
- `404`: inaccessible conversation, missing contract or unavailable attempt.
- `409 EXPERT_CHAT_CLOSED`: attempt cannot accept new messages.
- `409 MESSAGE_ID_CONFLICT`: same UUID reused with different content.

Sends use a transaction and write the verification session to serialize against
completion, return and reassignment. Previously saved retries may still be
acknowledged after closure; they never create a new message in a closed attempt.

## Rate a finished verification

The requester rates each finished attempt (`approved` or `returned`) once and can
change the rating for 7 days. Ratings live in `ExpertFeedback`, keyed by
`expertReviewId` + `attempt`, because a returned request can be taken by another expert.
Comments are encrypted at rest. Deleting the contract removes the comment and keeps the stars.

| Endpoint | Role | Meaning |
| --- | --- | --- |
| `GET /api/v1/reviews/:reviewId/verification/feedback?attempt=` | Requester | `{ attempt, status, canRate, editableUntil, feedback }` |
| `PUT /api/v1/reviews/:reviewId/verification/feedback` | Requester | Body `{ attempt, rating, comment? }`; `201` created, `200` changed |
| `GET /api/v1/expert-feedback/mine` | Expert | Own ratings; `meta.summary` has `average`, `count`, `lowCount` |
| `GET /api/v1/expert-feedback/experts` | Manager | Average, count and low ratings of every expert |
| `GET /api/v1/expert-feedback` | Manager | Ratings and comments; filters `expertId`, `rating` (`low` or `1`-`5`) |

The last three accept `period` (`all`, `week`, `month`, `quarter`, `year`; default `all`).
`rating` is 1-5; a comment (up to 1,000 characters) is required for 1-2 stars.
Managers see ratings and comments but never the conversation.
Errors: `409 FEEDBACK_NOT_OPEN` (not finished), `409 FEEDBACK_LOCKED` (after 7 days),
`409 FEEDBACK_EXISTS` (submitted at the same time from another tab).

## Verification

Run from `backend`:

```powershell
npm run build
npx jest --runInBand tests/expert-chat.test.cjs tests/expert-feedback.test.js
```

Tests use an isolated MongoDB memory replica set, real authentication middleware,
and HTTP requests through the review router. They do not alter the configured DB.

## Frontend integration

- Requester: open contract results, find the verification status, and select
  **Trao đổi với chuyên gia**. Only the original sender sees this action.
- Expert: open an assigned verification workspace and select
  **Trao đổi với người gửi**. The archived workspace opens that attempt's history.
- Both use `components/expert-consultation/` with shared message/composer components,
  TanStack infinite query and mutation hooks in `hooks/expert-consultation/`,
  separate API functions/types/schemas/query keys, and existing shadcn controls.
- Browser requests go through the authenticated Next route
  `/api/reviews/:reviewId/verification/messages`. The proxy checks role and POST
  origin, forwards the session token, and disables caching.
- Open conversations poll every five seconds while the dialog is visible. Older
  history loads through bounded cursor pages. Closed attempts are read-only.
- The composer retains content and UUID after a failed send for a safe manual retry.

Run from `frontend`:

```powershell
npm run test:expert-consultation
npm run test:expert-verification
npm run test:expert-consultation:browser
```

The browser check bundles the real chat components with isolated API fixtures and
runs Chrome headless at desktop/mobile sizes. It does not use real accounts or DB.
