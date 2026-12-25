"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { expertConsultationApi } from "@/lib/api/expert-consultation";
import { openChatSocket } from "@/lib/expert-consultation/chat-socket";
import type { ChatParticipant } from "@/types/expert-consultation";

const TYPING_REPEAT_MS = 2_000;
/** Longer than the repeat interval, so a lost "stopped" event cannot leave the hint on. */
const TYPING_EXPIRES_MS = 5_000;

/** Live state of an open conversation: the other person's presence and typing. */
export function useExpertChatRealtime({ reviewId, attempt, participant, enabled, onChanged, onConnected }: {
  reviewId: string;
  attempt: number;
  participant: ChatParticipant;
  enabled: boolean;
  onChanged: () => void;
  /** Must be stable, such as a state setter. */
  onConnected: (connected: boolean) => void;
}) {
  const [peerOnline, setPeerOnline] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);
  const socket = useRef<ReturnType<typeof openChatSocket> | null>(null);
  const lastTypingAt = useRef(0);
  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; }, [onChanged]);

  useEffect(() => {
    if (!enabled) return;
    const peer = participant === "expert" ? "requester" : "expert";
    let expires: ReturnType<typeof setTimeout> | undefined;
    const showTyping = (typing: boolean) => {
      clearTimeout(expires);
      setPeerTyping(typing);
      if (typing) expires = setTimeout(() => setPeerTyping(false), TYPING_EXPIRES_MS);
    };
    const reset = () => { onConnected(false); setPeerOnline(false); showTyping(false); };
    const current = openChatSocket(() => expertConsultationApi.ticket(reviewId, attempt), {
      onConnected: (value) => {
        if (!value) return reset();
        onConnected(true);
        // Messages may have arrived while the socket was down.
        changed.current();
      },
      onChanged: () => changed.current(),
      onPresence: (presence) => setPeerOnline(presence[peer]),
      onTyping: (from, typing) => { if (from === peer) showTyping(typing); },
    });
    socket.current = current;
    return () => {
      current.close();
      socket.current = null;
      reset();
    };
  }, [enabled, reviewId, attempt, participant, onConnected]);

  /** Call on every draft change; "typing" is repeated at most every two seconds. */
  const notifyTyping = useCallback((typing: boolean) => {
    const now = Date.now();
    if (typing ? now - lastTypingAt.current < TYPING_REPEAT_MS : !lastTypingAt.current) return;
    lastTypingAt.current = typing ? now : 0;
    socket.current?.sendTyping(typing);
  }, []);

  return { peerOnline, peerTyping, notifyTyping };
}
