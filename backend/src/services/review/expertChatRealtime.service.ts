import { createHmac } from 'crypto';
import type { Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import { Server, Socket } from 'socket.io';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../errors/AppError';
import { AccessTokenPayload } from '../../middlewares/auth.middleware';
import { OPEN_EXPERT_REVIEW_STATUSES } from '../../models/expertReview.model';
import { UserModel } from '../../models/user.model';
import { loadAccess } from '../identity/account.service';
import { conversation } from './expertChat.service';

/**
 * WebSocket channel of the expert chat. It carries signals only: "something changed",
 * who is online and who is typing. Messages are still sent and read through the REST
 * API, which validates, encrypts and re-checks access on every request.
 */
export const CHAT_SOCKET_PATH = '/ws/expert-chat';
const TICKET_SECONDS = 30;
/** Connections are renewed with a new ticket, so revoked access cannot linger. */
const MAX_CONNECTION_MS = 15 * 60 * 1000;
const TYPING_INTERVAL_MS = 500;
// A separate key: a ticket must never be accepted as an access token, or the reverse.
const TICKET_KEY = createHmac('sha256', env.JWT_ACCESS_SECRET).update('expert-chat-ticket').digest();

type Side = 'requester' | 'expert';
type Presence = Record<Side, boolean>;
interface ServerEvents {
  changed: () => void;
  presence: (presence: Presence) => void;
  typing: (event: { from: Side; typing: boolean }) => void;
}
interface ClientEvents {
  typing: (typing: unknown) => void;
}
interface ChatSocketData {
  reviewId: string;
  attempt: number;
  side: Side;
}
type ChatServer = Server<ClientEvents, ServerEvents, Record<string, never>, ChatSocketData>;
type ChatSocket = Socket<ClientEvents, ServerEvents, Record<string, never>, ChatSocketData>;

let io: ChatServer | undefined;

const reviewRoom = (reviewId: string) => `review:${reviewId}`;
const attemptRoom = ({ reviewId, attempt }: { reviewId: string; attempt: number }) =>
  `review:${reviewId}:${attempt}`;

async function openConversation(actor: AccessTokenPayload, reviewId: string, attempt: number) {
  const access = await conversation(actor, reviewId, attempt);
  if (!OPEN_EXPERT_REVIEW_STATUSES.some((status) => status === access.status))
    throw AppError.conflict('Cuộc trao đổi đã kết thúc.', 'EXPERT_CHAT_CLOSED');
  return access;
}

/**
 * A short-lived pass to open the socket. Browsers connect to the backend directly and
 * cannot read their httpOnly access token, so the Next.js proxy fetches this instead.
 */
export async function issueChatTicket(actor: AccessTokenPayload, reviewId: string, attempt: number) {
  await openConversation(actor, reviewId, attempt);
  return {
    ticket: jwt.sign({ sub: actor.sub, reviewId, attempt }, TICKET_KEY, { expiresIn: TICKET_SECONDS }),
  };
}

/** Resolves a ticket with the account's current role and organization, not the ones at issue time. */
async function redeemTicket(ticket: unknown): Promise<ChatSocketData> {
  if (typeof ticket !== 'string') throw AppError.unauthorized();
  const { sub, reviewId, attempt } = jwt.verify(ticket, TICKET_KEY) as {
    sub: string;
    reviewId: string;
    attempt: number;
  };
  const user = await UserModel.findOne({ _id: sub, isActive: true });
  if (!user?.emailVerifiedAt) throw AppError.unauthorized();
  const { role, orgId } = await loadAccess(user);
  const access = await openConversation({ sub, role, orgId }, reviewId, attempt);
  return { reviewId, attempt, side: access.senderType };
}

function announcePresence(server: ChatServer, room: string) {
  const members = server.sockets.adapter.rooms.get(room) ?? new Set<string>();
  const presence: Presence = { requester: false, expert: false };
  for (const id of members) {
    const member = server.sockets.sockets.get(id);
    if (member) presence[member.data.side] = true;
  }
  server.to(room).emit('presence', presence);
}

async function join(server: ChatServer, socket: ChatSocket) {
  const room = attemptRoom(socket.data);
  const { side } = socket.data;
  await socket.join([reviewRoom(socket.data.reviewId), room]);
  announcePresence(server, room);

  let lastTypingAt = 0;
  socket.on('typing', (typing) => {
    if (typeof typing !== 'boolean') return;
    const now = Date.now();
    if (typing && now - lastTypingAt < TYPING_INTERVAL_MS) return;
    if (typing) lastTypingAt = now;
    socket.to(room).emit('typing', { from: side, typing });
  });

  const renewal = setTimeout(() => socket.disconnect(true), MAX_CONNECTION_MS);
  socket.on('disconnect', () => {
    clearTimeout(renewal);
    socket.to(room).emit('typing', { from: side, typing: false });
    announcePresence(server, room);
  });
}

export function attachExpertChat(httpServer: HttpServer) {
  // The ticket is the only credential: no cookie is read, so other sites gain nothing by connecting.
  const server: ChatServer = new Server(httpServer, {
    path: CHAT_SOCKET_PATH,
    transports: ['websocket'],
    serveClient: false,
    maxHttpBufferSize: 10_000,
  });
  server.use((socket, next) => {
    redeemTicket(socket.handshake.auth.ticket).then(
      (data) => {
        socket.data = data;
        next();
      },
      () => next(new Error('Không thể kết nối cuộc trao đổi.')),
    );
  });
  server.on('connection', (socket) => {
    join(server, socket).catch((err: unknown) => {
      logger.warn('Expert chat socket could not join', {
        error: err instanceof Error ? err.message : String(err),
      });
      socket.disconnect(true);
    });
  });
  io = server;
  return server;
}

/** Tells open chats of a review to reload: a new message, or the verification changed status. */
export function notifyExpertChat(reviewId: string) {
  io?.to(reviewRoom(reviewId)).emit('changed');
}

/** Closes open sockets so the HTTP server can finish shutting down. */
export function closeExpertChat() {
  io?.disconnectSockets(true);
  io = undefined;
}
