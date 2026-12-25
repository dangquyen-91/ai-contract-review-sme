import type { ChatParticipant } from "./expert-consultation";
import type { ExpertVerificationStatus } from "./expert-verification";

export type ExpertMeetingStatus = "proposed" | "countered" | "confirmed" | "held" | "no_show" | "declined" | "cancelled"
  /** Every offered time passed without an answer from `closedBy`. */
  | "expired";
/** A finding the meeting can be linked to, titled as the current side may read it. */
export type MeetingFinding = { id: string; title: string };
export type ExpertMeeting = {
  id: string;
  status: ExpertMeetingStatus;
  question: string;
  /** Times offered by the side that proposed last: the expert when `countered`. */
  slots: string[];
  /** The requester picked the only slot from the expert's schedule. */
  fromSchedule: boolean;
  startsAt: string | null;
  link: string | null;
  minutes: string | null;
  findings: MeetingFinding[];
  closeReason: string | null;
  closedBy: ChatParticipant | null;
};
/** Decided by the server for the current side and time. */
export type MeetingPermissions = {
  canBook: boolean;
  canConfirm: boolean;
  canAnswer: boolean;
  canChangeLink: boolean;
  canJoin: boolean;
  canRecord: boolean;
  canMarkNoShow: boolean;
  canCancel: boolean;
};
export type ExpertMeetingState = {
  attempt: number;
  status: ExpertVerificationStatus;
  permissions: MeetingPermissions;
  /** The latest meeting of the attempt. */
  meeting: ExpertMeeting | null;
};
/** A free time of the expert, or times of the requester's own. */
export type BookExpertMeeting = { question: string } & ({ startsAt: string } | { slots: string[] });
export type MeetingAction =
  | { action: "confirm"; startsAt: string; link: string }
  | { action: "counter"; slots: string[]; link: string }
  | { action: "accept"; startsAt: string }
  | { action: "repropose"; slots: string[] }
  | { action: "pick_free"; startsAt: string }
  | { action: "change_link"; link: string }
  | { action: "record"; minutes: string; findingIds: string[] }
  | { action: "no_show" }
  | { action: "decline"; reason: string }
  | { action: "cancel"; reason?: string };
export type UpdateExpertMeeting = MeetingAction & { attempt: number; meetingId: string };
