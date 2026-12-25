# Expert consultation: text chat and online meeting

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
Read receipts and attachments are not included. Live updates are described below.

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

## Live updates (WebSocket)

Socket.IO on the API server, path `/ws/expert-chat`, WebSocket transport only
(`services/review/expertChatRealtime.service.ts`). It carries signals, never message
content; messages are still sent and read through the REST endpoints above.

1. `POST /api/v1/reviews/:reviewId/verification/chat-ticket` with `{ attempt }` returns a
   signed `ticket` valid for 30 seconds. Same access rule as the chat; `409` once the attempt ended.
   The Next route adds `url` (`REALTIME_URL`, default `API_BASE_URL`).
2. Connect with `auth: { ticket }`. The account's current role and access are checked again.

| Event | Direction | Meaning |
| --- | --- | --- |
| `changed` | server | A message was saved, the meeting changed, or an expert accepted, approved or returned the request: reload both |
| `presence` | server | `{ requester, expert }`: who has the conversation open |
| `typing` | both | Client sends a boolean; the other side receives `{ from, typing }` |

Connections close after 15 minutes and reopen with a new ticket, so revoked access ends.
Rooms live in the API process: running several API instances needs the Socket.IO Redis adapter.
In production the backend must be reachable from browsers over HTTPS and its host must allow WebSockets.

## Online meeting (Google Meet)

The requester asks for a video meeting; the expert picks a time and pastes a Google Meet
link created by hand. LawScan does not call any Google API and does not record. Meetings live in
`ExpertMeeting`; question, link, reasons and minutes are encrypted at rest and deleted with the contract.
Same access rule as the chat.

Status: `proposed` -> `confirmed` -> `held`, or `declined`, `cancelled`, `no_show`. An expert who is busy at
every requested time offers others (`countered`); the requester accepts one or answers with new times
(`proposed` again). A time is final only when one side offered it and the other accepted it.

| Endpoint | Role | Body |
| --- | --- | --- |
| `GET .../verification/meeting?attempt=` | Both | Returns `{ attempt, status, permissions, meeting }`; `meeting` is the latest of the attempt |
| `GET .../verification/meeting/slots?attempt=` | Requester | `{ hasSchedule, slots }`: free times from the expert's schedule |
| `POST .../verification/meeting` | Requester | `{ attempt, question, startsAt }` with one of the free times, or `{ attempt, question, slots }` with 2-5 different UTC times on :00 or :30, within 14 days |
| `PATCH .../verification/meeting` | Both | `{ attempt, meetingId, action, ... }`, see below |

| `action` | Who and when | Extra fields |
| --- | --- | --- |
| `confirm` | Expert, while proposed | `startsAt` (one of the slots), `link` |
| `counter` | Expert, while proposed | `slots` (1-5), `link` |
| `accept` | Requester, while countered: confirms at once | `startsAt` (one of the slots) |
| `repropose` | Requester, while countered | `slots` (2-5) |
| `pick_free` | Requester, while countered | `startsAt` (one of the free times) |
| `decline` | Expert, while proposed | `reason` |
| `change_link` | Expert, while confirmed | `link` |
| `record` | Expert, from 15 minutes before the start; again to correct it | `minutes`, `findingIds` |
| `no_show` | Expert, from 10 minutes after the start | |
| `cancel` | Requester until the start; expert any time (reason required) | `reason` |

- `permissions` tells the page what the current side can do now; the server checks it again on every write.
- `link` is returned to both sides while the meeting is confirmed, and to the expert alone while countered.
  The page shows it as a link with a copy button; the join button appears 15 minutes before the start.
- A proposed or countered meeting is `expired` once all its times have passed; `closedBy` is the side that did not
  answer. This is worked out when read, not stored. It can be booked again and does not hold up the approval.
- One meeting is held per attempt. A declined, cancelled or missed one can be booked again.
- Meetings have no fixed length. An expert cannot confirm two that start at the same time (unique index on `expertId` + `startsAt`).
- Approving is refused with `409 MEETING_OPEN` while a meeting is proposed, countered (and not expired) or confirmed.
  Returning the request cancels it.
- Other errors: `400 MEETING_TIME_PAST`, `409 MEETING_CLOSED` (verification not in progress),
  `409 MEETING_EXISTS`, `409 MEETING_CHANGED` (changed by the other side, or too early), `409 MEETING_TIME_TAKEN`.
- No email or reminder is sent. The meeting has its own button and dialog beside the chat button; the button
  shows the state within 15 seconds, the open dialog within 5, and both at once while the chat is open.

### Expert schedule

Each expert keeps their own free time on the page "Lịch hẹn" (`/expert-verification/schedule`), stored in
`ExpertSchedule`. Nobody else can change it. Without a schedule, requesters offer their own times as before.

| Endpoint | Role | Meaning |
| --- | --- | --- |
| `GET /api/v1/expert-schedule/mine` | Expert | `{ weekly, dates, meetings }`; `meetings` are the ones ahead, `inSchedule: false` when outside the ranges |
| `PUT /api/v1/expert-schedule/mine` | Expert | Replaces `{ weekly: [{ day, from, to }], dates: [{ date, ranges: [{ from, to }] }] }` |

- `day` is 0 (Sunday) to 6; times are `HH:mm` in Vietnamese time on :00 or :30. A range is at least one hour and
  ranges of one day do not overlap. An entry in `dates` replaces the weekly ranges of that date; no ranges is a day off.
  The page shows one calendar week at a time and asks whether a change goes into `weekly` or `dates`.
- Free times start one hour apart inside a range, from one hour to 14 days ahead. A time less than an hour from a
  meeting that is confirmed, offered by the expert, or picked from the schedule is left out, without saying why.
- A picked time is held until the expert confirms (adding the link), declines or offers other times, or the requester
  cancels. If two requesters pick the same time, the second gets `409 MEETING_TIME_TAKEN`. The expert cannot give a held
  time to someone else.
- Saving a schedule never changes existing meetings, and experts can still accept times outside it.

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
npx jest --runInBand tests/expert-chat.test.cjs tests/expert-feedback.test.js tests/expert-chat-realtime.test.js tests/expert-meeting.test.js tests/expert-schedule.test.js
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
- Open conversations reload on the WebSocket `changed` signal and poll every 30 seconds as a
  safety net, or every five seconds while the socket is down. Older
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
