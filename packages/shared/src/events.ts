import {
  AgentAnim,
  AgentCommandType,
  AgentStatus,
  CafeItem,
  EmoteType,
  ReactionType,
} from './enums';
import { CafePose } from './layout';
import { Vector3Position } from './roles';

export type { CafeJukeboxPayload } from './cafe62';

export const SOCKET_ROOMS = {
  AGENTS: 'room:agents',
  GUESTS: 'room:guests',
  DIRECTORS: 'room:directors',
} as const;

export const SOCKET_EVENTS = {
  // Server -> Client (broadcast)
  AGENT_UPDATE: 'agent:update',
  AGENT_ACTION: 'agent:action',
  AGENT_EMOTE: 'agent:emote',
  AGENT_BUBBLE: 'agent:bubble',
  CAFE_JUKEBOX: 'cafe:jukebox',
  CHAT_MESSAGE: 'chat:message',
  PIPELINE_UPDATE: 'pipeline:update',
  PIPELINE_HANDOFF: 'pipeline:handoff',
  SYSTEM_NOTIFY: 'system:notify',
  GUEST_REACTION: 'guest:reaction',
  GUEST_COMMENT: 'guest:comment',

  // Client -> Server
  AGENT_COMMAND: 'agent:command',
  GUEST_JOIN: 'guest:join',

  // Harness (Vòng 1A): sự kiện nội bộ theo phòng quyền
  HARNESS_RUN: 'harness:run',
  HARNESS_CHANGESET: 'harness:changeset',
  HARNESS_APPROVAL: 'harness:approval',
  HARNESS_BUDGET: 'harness:budget',
  HARNESS_PUBLIC: 'harness:public',
} as const;

export interface AgentUpdatePayload {
  agentId: string;
  status: AgentStatus;
  currentAction: string;
  position?: Vector3Position;
  /** Tư thế giải trí trong cafe (ngồi / ngồi sofa / cầm ly). Không đổi trạng thái nhiệm vụ. */
  cafePose?: CafePose | null;
  /** Ghế đang ngồi, chỉ có khi cafePose = 'sit'. */
  cafeSeatId?: string | null;
  /** Món đang cầm trên tay trong cafe (Phần 6.2). Tách khỏi cafePose để ngồi vẫn cầm được. */
  cafeItem?: CafeItem | null;
}

export interface AgentActionPayload {
  agentId: string;
  anim: AgentAnim;
  text?: string;
}

export interface ChatMessagePayload {
  fromAgentId: string;
  toAgentId: string | null;
  content: string;
}

/** Biểu cảm của một thành viên, phát cho thành viên khác và guest (Phần 6.1). */
export interface AgentEmotePayload {
  agentId: string;
  emote: EmoteType;
  startedAt: number;
  durationMs: number;
}

/** Bong bóng thoại ngắn trên đầu nhân vật khi gửi chat gần (Phần 6.1). Tin riêng chỉ tới người gửi + người nhận. */
export interface AgentBubblePayload {
  agentId: string;
  text: string;
  isPrivate: boolean;
}

export interface PipelineUpdatePayload {
  pipelineId: string;
  currentStep: number;
  status: string;
}

export interface PipelineHandoffPayload {
  pipelineId: string;
  fromAgentId: string;
  toAgentId: string | null;
  from?: string;
  to?: string | null;
  stepTitle: string;
}

export type SystemNotifyCategory = 'approval' | 'overdue' | 'run_error' | 'budget' | 'general';

export interface SystemNotifyPayload {
  text: string;
  kind: string;
  /** Vòng 2: loại thông báo để người dùng tắt/bật và chống spam. */
  category?: SystemNotifyCategory;
  /** Số sự kiện đã gộp vào một thông báo (chống spam). */
  groupedCount?: number;
}

export interface GuestReactionPayload {
  reactionType: ReactionType;
  targetAgentId?: string | null;
  position: Vector3Position;
}

export interface GuestCommentPayload {
  guestName: string;
  content: string;
}

export interface AgentCommandPayload {
  agentId: string;
  type: AgentCommandType;
  payload: Record<string, unknown>;
}

export interface GuestJoinPayload {
  guestName?: string;
}

export type HarnessPublicState =
  | 'IDLE'
  | 'RUNNING'
  | 'WAITING_APPROVAL'
  | 'ERROR'
  | 'BLOCKED'
  | 'RECENTLY_DONE';

/** Sự kiện công khai cho trạng thái 3D: chỉ agentId + trạng thái, không nội dung/chi phí. */
export interface HarnessPublicPayload {
  kind: 'run' | 'changeset' | 'approval';
  agentId?: string | null;
  status?: string;
  riskLevel?: string | null;
}

export interface HarnessPublicStatusRow {
  agentId: string;
  role: string;
  state: HarnessPublicState;
  label: string;
  since: string | null;
}

export const GUEST_REACTION_LIMIT_PER_SEC = 2;
export const POSITION_RELAY_MAX_HZ = 20;

/** Phần 6.1: thời gian diễn một emote (ms). */
export const EMOTE_DURATION_MS = 2600;
/** Phần 6.1: cooldown chống spam emote cho mỗi người (ms). */
export const EMOTE_COOLDOWN_MS = 1000;
/** Phần 6.1: độ dài tối đa của bong bóng chat gần (ký tự). */
export const CHAT_BUBBLE_MAX_CHARS = 80;
/** Phần 6.1: thời gian hiện bong bóng chat gần (ms). */
export const CHAT_BUBBLE_DURATION_MS = 5200;

/** Phần 6.2: cooldown đổi bài jukebox (ms). */
export const CAFE_JUKEBOX_COOLDOWN_MS = 800;
