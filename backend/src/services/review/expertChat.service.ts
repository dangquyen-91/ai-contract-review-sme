import mongoose, { ClientSession, Types } from 'mongoose';
import { AccessTokenPayload } from '../../middlewares/auth.middleware';
import { AppError } from '../../errors/AppError';
import { ContractModel } from '../../models/contract.model';
import { EXPERT_CHAT_SENDERS, ExpertReviewModel } from '../../models/expertReview.model';
import { ExpertWorkRecordModel } from '../../models/expertWorkRecord.model';
import { UserModel } from '../../models/user.model';
import { decryptField, encryptField } from '../../utils/fieldEncryption';
import { ExpertChatQuery, SendExpertMessage } from '../../validations/expertChat.validation';

/** The verification attempt `actor` takes part in, as its requester or its expert. */
export async function conversation(
  actor: AccessTokenPayload,
  reviewId: string,
  attempt?: number,
  db?: ClientSession,
) {
  const current = await ExpertReviewModel.findOne({ reviewId }).session(db ?? null);
  const missing = () => AppError.notFound('Không tìm thấy cuộc trò chuyện.');
  if (!current) throw missing();
  const selectedAttempt = attempt ?? current.attempt;
  const record =
    selectedAttempt === current.attempt
      ? current
      : await ExpertWorkRecordModel.findOne({
          expertReviewId: current._id,
          attempt: selectedAttempt,
        }).session(db ?? null);
  if (
    !record ||
    !(await ContractModel.exists({ _id: current.contractId, orgId: current.orgId }).session(
      db ?? null,
    ))
  )
    throw missing();

  let senderType: 'requester' | 'expert';
  if (actor.role === 'expert' && record.expertId?.toString() === actor.sub) {
    senderType = 'expert';
  } else {
    const scope = actor.role === 'user' ? actor.sub : actor.orgId;
    if (
      !['owner', 'staff', 'user'].includes(actor.role) ||
      scope !== current.orgId.toString() ||
      record.requestedBy.toString() !== actor.sub
    )
      throw missing();
    senderType = 'requester';
  }
  return {
    current,
    attempt: selectedAttempt,
    senderType,
    status: record.status,
    expertId: record.expertId,
    canSend:
      selectedAttempt === current.attempt &&
      current.status === 'in_progress' &&
      Boolean(current.expertId),
  };
}

interface StoredMessage {
  _id: Types.ObjectId;
  attempt: number;
  sequence: number;
  senderId: Types.ObjectId;
  senderType: (typeof EXPERT_CHAT_SENDERS)[number];
  clientMessageId: string;
  content: string;
  createdAt: Date;
}

function messageView(message: StoredMessage, senderName?: string) {
  return {
    id: String(message._id),
    attempt: message.attempt,
    senderId: String(message.senderId),
    senderType: message.senderType,
    senderName: senderName ?? null,
    clientMessageId: message.clientMessageId,
    content: String(decryptField(message.content)),
    createdAt: message.createdAt,
  };
}

async function storedMessages(expertReviewId: Types.ObjectId, attempt: number) {
  const stored = await ExpertReviewModel.findById(expertReviewId).select('+messages').lean();
  return ((stored?.messages ?? []) as StoredMessage[])
    .filter((message) => message.attempt === attempt)
    .sort((a, b) => a.sequence - b.sequence);
}

export async function listExpertMessages(
  actor: AccessTokenPayload,
  reviewId: string,
  query: ExpertChatQuery,
) {
  const access = await conversation(actor, reviewId, query.attempt);
  const conversationMessages = await storedMessages(access.current._id, access.attempt);
  const cursorId = query.before ?? query.after;
  const cursor = cursorId ? conversationMessages.find((message) => String(message._id) === cursorId) : null;
  if (cursorId && !cursor)
    throw AppError.badRequest('Con trỏ tin nhắn không thuộc cuộc trò chuyện này.');
  const scoped = conversationMessages.filter((message) =>
    cursor && query.before
      ? message.sequence < cursor.sequence
      : cursor && query.after
        ? message.sequence > cursor.sequence
        : true,
  );
  const messages = (query.after ? scoped : [...scoped].reverse()).slice(0, query.limit + 1);
  const hasMore = messages.length > query.limit;
  const page = messages.slice(0, query.limit);
  if (!query.after) page.reverse();
  const senders = await UserModel.find({ _id: { $in: page.map((message) => message.senderId) } }).select('name').lean();
  const names = new Map(senders.map((sender) => [String(sender._id), sender.name]));
  return {
    attempt: access.attempt,
    status: access.status,
    canSend: access.canSend,
    items: page.map((message) => messageView(message, names.get(String(message.senderId)))),
    hasMore,
    nextBefore: page[0] ? String(page[0]._id) : null,
    nextAfter: page.length ? String(page[page.length - 1]._id) : null,
  };
}

export async function sendExpertMessage(
  actor: AccessTokenPayload,
  reviewId: string,
  input: SendExpertMessage,
) {
  return mongoose.connection.transaction(async (db) => {
    const access = await conversation(actor, reviewId, input.attempt, db);
    const sender = await UserModel.findById(actor.sub).select('name').session(db);
    const senderId = new Types.ObjectId(actor.sub);
    const stored = await ExpertReviewModel.findById(access.current._id)
      .select({
        messages: { $elemMatch: { attempt: input.attempt, senderId, clientMessageId: input.clientMessageId } },
      })
      .session(db)
      .lean();
    const previous = stored?.messages?.[0] as StoredMessage | undefined;
    if (previous) {
      if (decryptField(previous.content) !== input.content)
        throw AppError.conflict(
          'Mã tin nhắn đã được dùng cho nội dung khác.',
          'MESSAGE_ID_CONFLICT',
        );
      return { message: messageView(previous, sender?.name), replayed: true };
    }
    if (!access.canSend)
      throw AppError.conflict(
        'Chỉ có thể gửi tin nhắn khi chuyên gia đang xác minh.',
        'EXPERT_CHAT_CLOSED',
      );
    // Serialize sending against completion, return, reopening and reassignment.
    const locked = await ExpertReviewModel.findOneAndUpdate(
      {
        _id: access.current._id,
        attempt: input.attempt,
        status: 'in_progress',
        requestedBy: access.current.requestedBy,
        expertId: access.current.expertId,
      },
      { $inc: { __v: 1, chatSequence: 1 } },
      { session: db, new: true },
    );
    if (!locked)
      throw AppError.conflict(
        'Yêu cầu xác minh đã thay đổi. Vui lòng tải lại.',
        'EXPERT_CHAT_CLOSED',
      );
    const message: StoredMessage = {
      _id: new Types.ObjectId(),
      attempt: input.attempt,
      sequence: locked.chatSequence,
      senderId,
      senderType: access.senderType,
      clientMessageId: input.clientMessageId,
      content: String(encryptField(input.content)),
      createdAt: new Date(),
    };
    await ExpertReviewModel.updateOne({ _id: access.current._id }, { $push: { messages: message } }, { session: db });
    return { message: messageView(message, sender?.name), replayed: false };
  });
}
