import {
  AgentAnim,
  AgentRole,
  AgentStatus,
  CafeItem,
  CafePose,
  ReactionType,
  StepStatus,
  Vector3Position,
} from '@clb/shared';

export interface AgentRecord {
  id: string;
  role: AgentRole;
  realUserName: string;
  telegramUserId: string | null;
  avatarModel: string;
  deskIndex: number;
  status: AgentStatus;
  currentAction: string;
  lastActive: string;
  position: Vector3Position;
  /** Tư thế giải trí trong cafe (Phần 4). Không thay đổi status/currentAction. */
  cafePose?: CafePose | null;
  cafeSeatId?: string | null;
  /** Món đang cầm (Phần 6.2), tách khỏi cafePose. */
  cafeItem?: CafeItem | null;
}

export interface PipelineStepRecord {
  id: string;
  pipelineId: string;
  stepOrder: number;
  title: string;
  status: StepStatus;
  assignedAgentId: string;
  inputPayload?: unknown;
  outputPayload?: unknown;
  rejectReason?: string | null;
  startedAt: string | null;
  completedAt: string | null;
  assignedAgent?: {
    id: string;
    role: AgentRole;
    realUserName: string;
    deskIndex: number;
    status: AgentStatus;
  };
}

export interface PipelineRecord {
  id: string;
  title: string;
  description: string | null;
  currentStep: number;
  status: string;
  createdAt: string;
  updatedAt: string;
  steps: PipelineStepRecord[];
}

export interface AuthSession {
  token: string;
  agentId: string;
  role: AgentRole;
  memberCode: string;
  displayName: string;
}

export interface ActiveBubble {
  text: string;
  anim: AgentAnim;
  expiresAt: number;
}

export interface HandoffVisualEffect {
  kind: 'source' | 'target';
  fromAgentId: string;
  toAgentId: string | null;
  stepTitle: string;
  expiresAt: number;
}

export interface FloatingReaction {
  id: string;
  reactionType: ReactionType;
  targetAgentId: string | null;
  position: Vector3Position;
  expiresAt: number;
}

export interface SystemBanner {
  id: string;
  text: string;
  kind: string;
  expiresAt: number;
}

export interface SystemNotificationItem {
  id: string;
  time: string;
  text: string;
  kind: string;
  category?: string;
  groupedCount?: number;
}

export interface ActivityFeedItem {
  id: string;
  time: string;
  actor: string;
  text: string;
  kind: 'info' | 'handoff' | 'chat' | 'status' | 'guest' | 'success';
}

export interface ChatLogItem {
  id: string;
  time: string;
  fromAgentId: string;
  toAgentId: string | null;
  content: string;
}

export interface ChatHistoryItem {
  id: string;
  senderAgentId: string;
  targetAgentId: string | null;
  content: string;
  createdAt: string;
  senderAgent: {
    id: string;
    role: AgentRole;
    realUserName: string;
  };
  targetAgent?: {
    id: string;
    role: AgentRole;
    realUserName: string;
  } | null;
}

export interface NotificationHistoryItem {
  id: string;
  targetAgentId: string;
  pipelineId: string;
  stepId: string | null;
  kind: string;
  message: string;
  payload: unknown;
  consumedByTelegram: boolean;
  consumedByWeb: boolean;
  createdAt: string;
  targetAgent: {
    id: string;
    role: AgentRole;
    realUserName: string;
  };
}

export interface GuestCommentItem {
  id: string;
  time: string;
  guestName: string;
  content: string;
}

export type AgentReactionCounts = Record<ReactionType, number>;
