import { isApiClientError } from "@/lib/api/client";
import type { ChatParticipant, ChatPresence, ExpertChatTicket } from "@/types/expert-consultation";

const CHAT_SOCKET_PATH = "/ws/expert-chat";
const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export type ChatSocketHandlers = {
  /** A message was sent, or the verification changed status: reload the conversation. */
  onChanged: () => void;
  onPresence: (presence: ChatPresence) => void;
  onTyping: (from: ChatParticipant, typing: boolean) => void;
  onConnected: (connected: boolean) => void;
};

/**
 * Keeps one WebSocket open for a conversation. Tickets last 30 seconds, so every
 * (re)connection asks for a new one instead of using Socket.IO's own reconnection.
 */
export function openChatSocket(getTicket: () => Promise<ExpertChatTicket>, handlers: ChatSocketHandlers) {
  let closed = false;
  let delay = RETRY_MIN_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let socket: import("socket.io-client").Socket | undefined;

  function retry() {
    if (closed) return;
    clearTimeout(timer);
    timer = setTimeout(() => { void connect(); }, delay);
    delay = Math.min(delay * 2, RETRY_MAX_MS);
  }

  async function connect() {
    try {
      const [{ io }, { ticket, url }] = await Promise.all([import("socket.io-client"), getTicket()]);
      if (closed) return;
      const current = io(url, { path: CHAT_SOCKET_PATH, transports: ["websocket"], reconnection: false, forceNew: true, auth: { ticket } });
      socket = current;
      current.on("connect", () => { delay = RETRY_MIN_MS; handlers.onConnected(true); });
      current.on("changed", handlers.onChanged);
      current.on("presence", handlers.onPresence);
      current.on("typing", (event: { from: ChatParticipant; typing: boolean }) => handlers.onTyping(event.from, event.typing));
      current.on("connect_error", () => { current.close(); retry(); });
      current.on("disconnect", () => {
        if (closed) return;
        handlers.onConnected(false);
        retry();
      });
    } catch (error) {
      // No access, or the conversation has ended: polling already shows why, so stop here.
      const status = isApiClientError(error) ? error.status ?? 0 : 0;
      if (status >= 400 && status < 500 && status !== 429) return;
      retry();
    }
  }

  void connect();
  return {
    sendTyping(typing: boolean) {
      if (socket?.connected) socket.emit("typing", typing);
    },
    close() {
      closed = true;
      clearTimeout(timer);
      socket?.close();
    },
  };
}
