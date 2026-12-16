import { io, Socket } from 'socket.io-client';
import {
  AgentActionPayload,
  AgentBubblePayload,
  AgentCommandPayload,
  AgentEmotePayload,
  AgentUpdatePayload,
  CafeItem,
  CafeJukeboxPayload,
  ChatMessagePayload,
  GuestCommentPayload,
  GuestReactionPayload,
  HarnessPublicPayload,
  PipelineHandoffPayload,
  PipelineUpdatePayload,
  ReactionType,
  SOCKET_EVENTS,
  SystemNotifyPayload,
  Vector3Position,
} from '@clb/shared';
import { SERVER_URL } from '../config/env';
import { useOfficeStore } from '../stores/officeStore';
import { fetchAgents, fetchPipelineById, fetchPipelines } from './api';
import { syncGuestHistory } from './guestActions';

let activeSocket: Socket | null = null;
let currentToken: string | null | undefined = undefined;

/**
 * Gửi vị trí đi bộ lên server: khoảng 12 gói/giây khi đang đi, không gửi khi đứng yên.
 * Dùng lại event agent:command type MOVE của Phần 0/1, không thêm hệ vị trí thứ hai.
 */
const POSITION_SEND_INTERVAL_MS = 80;
const POSITION_SEND_MIN_DISTANCE = 0.02;

let lastPositionSentAt = 0;
let lastPositionSent: { x: number; z: number } | null = null;

export function sendLocalPosition(position: Vector3Position, force = false): void {
  const agentId = useOfficeStore.getState().auth?.agentId;
  if (!agentId || !activeSocket || !activeSocket.connected) return;

  const now = performance.now();
  if (!force && now - lastPositionSentAt < POSITION_SEND_INTERVAL_MS) return;
  if (
    !force &&
    lastPositionSent &&
    Math.hypot(position.x - lastPositionSent.x, position.z - lastPositionSent.z) <
      POSITION_SEND_MIN_DISTANCE
  ) {
    return;
  }

  lastPositionSentAt = now;
  lastPositionSent = { x: position.x, z: position.z };

  // Không đợi ack: gói vị trí là fire-and-forget, server tự chặn gói sai.
  // rotationY chuẩn hoá về [-π, π] để gói tin không phình theo thời gian.
  const rawRotationY = position.rotationY ?? 0;
  const rotationY = Math.atan2(Math.sin(rawRotationY), Math.cos(rawRotationY));
  activeSocket.emit(SOCKET_EVENTS.AGENT_COMMAND, {
    agentId,
    type: 'MOVE',
    payload: { position: { ...position, rotationY } },
  } as AgentCommandPayload);
}

/**
 * Gửi tư thế cafe (ngồi ghế / ngồi sofa / cầm ly) lên server.
 * Dùng lại `agent:command` MOVE của Phần 3, thêm `cafePose` + `cafeSeatId`.
 * Gói này không đổi trạng thái nhiệm vụ và không bị giới hạn 80 ms của gói đi bộ.
 */
export function sendCafePose(
  position: Vector3Position,
  pose: 'sit' | 'sofa' | null,
  seatId: string | null,
): void {
  const agentId = useOfficeStore.getState().auth?.agentId;
  if (!agentId || !activeSocket || !activeSocket.connected) return;

  const rawRotationY = position.rotationY ?? 0;
  const rotationY = Math.atan2(Math.sin(rawRotationY), Math.cos(rawRotationY));

  // Đổi tư thế xong thì gói đi bộ kế tiếp phải được gửi ngay, không bị bỏ vì trùng toạ độ.
  lastPositionSentAt = 0;
  lastPositionSent = null;

  activeSocket.emit(SOCKET_EVENTS.AGENT_COMMAND, {
    agentId,
    type: 'MOVE',
    payload: {
      position: { ...position, rotationY },
      cafePose: pose,
      cafeSeatId: seatId,
    },
  } as unknown as AgentCommandPayload);
}

export function resetLocalPositionSender(): void {
  lastPositionSentAt = 0;
  lastPositionSent = null;
}

export function connectOfficeSocket(token: string | null): Socket {
  if (activeSocket && currentToken === token) {
    return activeSocket;
  }

  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
  }

  currentToken = token;
  resetLocalPositionSender();
  const store = useOfficeStore.getState();
  store.setConnectionStatus('connecting');

  const socket = io(SERVER_URL, {
    transports: ['websocket', 'polling'],
    auth: token ? { token } : undefined,
    query: token ? undefined : { guestName: store.guestName },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  socket.on('connect', () => {
    const st = useOfficeStore.getState();
    st.setConnectionStatus('connected');
    if (!token) {
      socket.emit(
        SOCKET_EVENTS.GUEST_JOIN,
        { guestName: st.guestName },
        (ack?: { ok?: boolean; guestSession?: string; guestName?: string }) => {
          if (ack?.ok) {
            const storeNow = useOfficeStore.getState();
            if (ack.guestSession) storeNow.setGuestSession(ack.guestSession);
            if (ack.guestName && ack.guestName !== storeNow.guestName) {
              storeNow.setGuestName(ack.guestName);
            }
          }
        },
      );
    } else {
      st.setGuestSession(null);
    }
    // Đồng bộ lại snapshot phòng trường hợp miss event lúc đang reconnect
    void Promise.all([fetchAgents(), fetchPipelines(token)])
      .then(([agents, pipelines]) => {
        useOfficeStore.getState().setInitialData(agents, pipelines);
      })
      .catch(() => {
        // ignore background sync error if initial load handles it
      });
    void syncGuestHistory();
    void useOfficeStore.getState().refreshHarnessStatus();
  });

  socket.on('disconnect', () => {
    const st = useOfficeStore.getState();
    st.setConnectionStatus('disconnected');
    st.setGuestSession(null);
    resetLocalPositionSender();
  });

  socket.on('connect_error', () => {
    useOfficeStore.getState().setConnectionStatus('disconnected');
  });

  socket.on(SOCKET_EVENTS.AGENT_UPDATE, (payload: AgentUpdatePayload) => {
    useOfficeStore.getState().applyAgentUpdate(payload);
  });

  socket.on(SOCKET_EVENTS.AGENT_ACTION, (payload: AgentActionPayload) => {
    useOfficeStore.getState().applyAgentAction(payload);
  });

  socket.on(SOCKET_EVENTS.AGENT_EMOTE, (payload: AgentEmotePayload) => {
    useOfficeStore.getState().applyAgentEmote(payload);
  });

  socket.on(SOCKET_EVENTS.AGENT_BUBBLE, (payload: AgentBubblePayload) => {
    useOfficeStore.getState().applyChatBubble(payload);
  });

  socket.on(SOCKET_EVENTS.CAFE_JUKEBOX, (payload: CafeJukeboxPayload) => {
    useOfficeStore.getState().applyCafeJukebox(payload);
  });

  socket.on(SOCKET_EVENTS.CHAT_MESSAGE, (payload: ChatMessagePayload) => {
    useOfficeStore.getState().applyChatMessage(payload);
  });

  socket.on(SOCKET_EVENTS.PIPELINE_UPDATE, (payload: PipelineUpdatePayload) => {
    useOfficeStore.getState().applyPipelineUpdate(payload);
    const activeToken = useOfficeStore.getState().auth?.token || null;
    void fetchPipelineById(payload.pipelineId, activeToken)
      .then((full) => useOfficeStore.getState().upsertPipeline(full))
      .catch(() => {
        // keep partial update if single fetch fails
      });
  });

  socket.on(SOCKET_EVENTS.PIPELINE_HANDOFF, (payload: PipelineHandoffPayload) => {
    useOfficeStore.getState().applyPipelineHandoff(payload);
  });

  socket.on(SOCKET_EVENTS.SYSTEM_NOTIFY, (payload: SystemNotifyPayload) => {
    useOfficeStore.getState().applySystemNotify(payload);
  });

  socket.on(SOCKET_EVENTS.HARNESS_PUBLIC, (payload: HarnessPublicPayload) => {
    useOfficeStore.getState().applyHarnessPublic(payload);
  });

  socket.on(SOCKET_EVENTS.HARNESS_RUN, () => {
    useOfficeStore.setState((s) => ({ harnessRefreshNonce: s.harnessRefreshNonce + 1 }));
  });
  socket.on(SOCKET_EVENTS.HARNESS_CHANGESET, () => {
    useOfficeStore.setState((s) => ({ harnessRefreshNonce: s.harnessRefreshNonce + 1 }));
  });
  socket.on(SOCKET_EVENTS.HARNESS_APPROVAL, () => {
    useOfficeStore.setState((s) => ({ harnessRefreshNonce: s.harnessRefreshNonce + 1 }));
  });
  socket.on(SOCKET_EVENTS.HARNESS_BUDGET, () => {
    useOfficeStore.setState((s) => ({ harnessRefreshNonce: s.harnessRefreshNonce + 1 }));
  });

  socket.on(SOCKET_EVENTS.GUEST_REACTION, (payload: GuestReactionPayload) => {
    useOfficeStore.getState().applyGuestReaction(payload);
  });

  socket.on(SOCKET_EVENTS.GUEST_COMMENT, (payload: GuestCommentPayload) => {
    useOfficeStore.getState().applyGuestComment(payload);
  });

  activeSocket = socket;
  return socket;
}

export function disconnectOfficeSocket(): void {
  if (activeSocket) {
    activeSocket.removeAllListeners();
    activeSocket.disconnect();
    activeSocket = null;
    currentToken = undefined;
  }
}

export function emitAgentCommand(
  command: AgentCommandPayload,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!activeSocket || !activeSocket.connected) {
      resolve({ ok: false, error: 'SOCKET_NOT_CONNECTED' });
      return;
    }
    activeSocket.emit(
      SOCKET_EVENTS.AGENT_COMMAND,
      command,
      (ack?: { ok?: boolean; error?: string }) => {
        resolve({ ok: Boolean(ack?.ok), error: ack?.error });
      },
    );
  });
}

export function emitAgentEmote(emote: AgentEmotePayload['emote']): Promise<{ ok: boolean; error?: string }> {
  const agentId = useOfficeStore.getState().auth?.agentId;
  if (!agentId) return Promise.resolve({ ok: false, error: 'FORBIDDEN_GUEST_COMMAND' });
  return emitAgentCommand({
    agentId,
    type: 'EMOTE',
    payload: { emote },
  });
}

export function emitCafeItem(item: CafeItem | null): Promise<{ ok: boolean; error?: string }> {
  const agentId = useOfficeStore.getState().auth?.agentId;
  if (!agentId) return Promise.resolve({ ok: false, error: 'FORBIDDEN_GUEST_COMMAND' });
  return emitAgentCommand({
    agentId,
    type: 'CAFE_ITEM',
    payload: { item },
  });
}

export function emitCafeJukebox(
  trackId: string | null,
  playing: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const agentId = useOfficeStore.getState().auth?.agentId;
  if (!agentId) return Promise.resolve({ ok: false, error: 'FORBIDDEN_GUEST_COMMAND' });
  return emitAgentCommand({
    agentId,
    type: 'CAFE_JUKEBOX',
    payload: { trackId, playing },
  });
}

export function emitGuestJoin(
  guestName: string,
): Promise<{
  ok: boolean;
  guestName?: string;
  guestSession?: string;
  error?: string;
  message?: string;
}> {
  return new Promise((resolve) => {
    if (!activeSocket || !activeSocket.connected) {
      resolve({ ok: false, error: 'SOCKET_NOT_CONNECTED' });
      return;
    }
    activeSocket.emit(
      SOCKET_EVENTS.GUEST_JOIN,
      { guestName },
      (ack?: {
        ok?: boolean;
        guestName?: string;
        guestSession?: string;
        error?: string;
        message?: string;
      }) => {
        resolve({
          ok: Boolean(ack?.ok),
          guestName: ack?.guestName,
          guestSession: ack?.guestSession,
          error: ack?.error,
          message: ack?.message,
        });
      },
    );
  });
}

export function emitGuestReaction(
  reactionType: ReactionType,
  targetAgentId?: string | null,
  position?: Vector3Position,
): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    if (!activeSocket || !activeSocket.connected) {
      resolve({ ok: false, error: 'SOCKET_NOT_CONNECTED' });
      return;
    }
    activeSocket.emit(
      SOCKET_EVENTS.GUEST_REACTION,
      {
        reactionType,
        ...(targetAgentId ? { targetAgentId } : {}),
        ...(position ? { position } : {}),
      },
      (ack?: { ok?: boolean; error?: string }) => {
        resolve({ ok: Boolean(ack?.ok), error: ack?.error });
      },
    );
  });
}

export function emitGuestComment(
  guestName: string,
  content: string,
): Promise<{ ok: boolean; filtered?: boolean; content?: string; error?: string }> {
  return new Promise((resolve) => {
    if (!activeSocket || !activeSocket.connected) {
      resolve({ ok: false, error: 'SOCKET_NOT_CONNECTED' });
      return;
    }
    activeSocket.emit(
      SOCKET_EVENTS.GUEST_COMMENT,
      { guestName, content },
      (ack?: { ok?: boolean; filtered?: boolean; content?: string; error?: string }) => {
        resolve({
          ok: Boolean(ack?.ok),
          filtered: ack?.filtered,
          content: ack?.content,
          error: ack?.error,
        });
      },
    );
  });
}
