import { create } from 'zustand';
import {
  AGENT_ROLE_BY_KEY,
  AgentActionPayload,
  AgentBubblePayload,
  AgentEmotePayload,
  CafeJukeboxPayload,
  AgentRole,
  AgentStatus,
  AgentUpdatePayload,
  ChatMessagePayload,
  GuestCommentPayload,
  GuestReactionPayload,
  HarnessPublicPayload,
  HarnessPublicState,
  HarnessPublicStatusRow,
  PipelineHandoffPayload,
  PipelineUpdatePayload,
  ReactionType,
  SystemNotifyPayload,
} from '@clb/shared';
import { CHAT_BUBBLE_DURATION_MS } from '@clb/shared';
import { CameraPresetKey, REACTION_EMOJI } from '../config/officeTheme';
import { transientPositionStore } from './transientPositionStore';
import {
  ActiveBubble,
  ActivityFeedItem,
  AgentReactionCounts,
  AgentRecord,
  AuthSession,
  ChatHistoryItem,
  ChatLogItem,
  FloatingReaction,
  GuestCommentItem,
  HandoffVisualEffect,
  NotificationHistoryItem,
  PipelineRecord,
  SystemBanner,
  SystemNotificationItem,
} from '../types/office';

const SESSION_STORAGE_KEY = 'clb_office_member_auth';

/**
 * Tư thế cafe nhận được qua socket trước khi danh sách agent tải xong.
 * Giữ lại rồi ghép vào setInitialData để người mới vào vẫn thấy đúng tư thế.
 */
const pendingCafePoses = new Map<
  string,
  { pose: AgentRecord['cafePose']; seatId: string | null; item: AgentRecord['cafeItem'] }
>();
const GUEST_NAME_STORAGE_KEY = 'clb_office_guest_name';

function emptyReactionCounts(): AgentReactionCounts {
  return {
    [ReactionType.HEART]: 0,
    [ReactionType.CLAP]: 0,
    [ReactionType.COFFEE]: 0,
    [ReactionType.FIRE]: 0,
  };
}

function loadOrCreateGuestName(): string {
  try {
    const saved = sessionStorage.getItem(GUEST_NAME_STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim().slice(0, 30);
    const generated = `Khách #${Math.floor(1000 + Math.random() * 9000)}`;
    sessionStorage.setItem(GUEST_NAME_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `Khách #${Math.floor(1000 + Math.random() * 9000)}`;
  }
}

function readVisitCodeFromUrl(): string | null {
  try {
    const val = new URLSearchParams(window.location.search).get('visit');
    return val && val.trim() ? val.trim().slice(0, 24) : null;
  } catch {
    return null;
  }
}

function loadSavedAuth(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (parsed?.token && parsed?.agentId) return parsed;
    return null;
  } catch {
    return null;
  }
}

function nowTimeStr(withSeconds = false): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!withSeconds) return `${hh}:${mm}`;
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function formatIsoTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return nowTimeStr(true);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function makeUid(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getRoleLabel(agent: AgentRecord | undefined): string {
  if (!agent) return 'Agent';
  return AGENT_ROLE_BY_KEY[agent.role]?.displayName || agent.role;
}

export type MemberTabKey = 'task' | 'pipelines' | 'content' | 'chat' | 'notifications' | 'admin' | 'myharness';

const NOTIFY_PREFS_KEY = 'clb.notifyPrefs';
export type NotifyCategory = 'approval' | 'overdue' | 'run_error' | 'budget';
export const NOTIFY_CATEGORY_LABELS: Record<NotifyCategory, string> = {
  approval: 'Change set chờ duyệt',
  overdue: 'Bài trễ lịch',
  run_error: 'Run lỗi',
  budget: 'Ngân sách sắp vượt',
};
export function getNotifyPrefs(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(NOTIFY_PREFS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}
export function setNotifyPref(category: string, enabled: boolean): void {
  try {
    const next = { ...getNotifyPrefs(), [category]: enabled };
    window.localStorage.setItem(NOTIFY_PREFS_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('clb-notify-prefs', { detail: next }));
  } catch {
    // localStorage bị chặn — bỏ qua
  }
}

export interface HarnessAgentStatus {
  state: HarnessPublicState;
  label: string;
  since: string | null;
  updatedAt: number;
  bubbleText?: string | null;
  bubbleExpiresAt?: number | null;
}

const HARNESS_LABEL: Record<HarnessPublicState, string> = {
  IDLE: 'Rảnh',
  RUNNING: 'Đang chạy',
  WAITING_APPROVAL: 'Chờ duyệt',
  ERROR: 'Lỗi',
  BLOCKED: 'Bị chặn',
  RECENTLY_DONE: 'Hoàn thành gần đây',
};

const HARNESS_BUBBLE: Record<HarnessPublicState, string> = {
  IDLE: '',
  RUNNING: 'Đang chạy…',
  WAITING_APPROVAL: 'Chờ duyệt',
  ERROR: 'Có lỗi',
  BLOCKED: 'Bị chặn',
  RECENTLY_DONE: 'Hoàn tất',
};

function harnessStateFromRunStatus(status: string | undefined | null): HarnessPublicState | null {
  switch (status) {
    case 'QUEUED':
    case 'RUNNING':
    case 'VERIFYING':
      return 'RUNNING';
    case 'WAITING_APPROVAL':
    case 'WAITING_INPUT':
      return 'WAITING_APPROVAL';
    case 'FAILED':
    case 'INTERRUPTED':
      return 'ERROR';
    case 'BLOCKED':
      return 'BLOCKED';
    case 'SUCCEEDED':
      return 'RECENTLY_DONE';
    case 'CANCELLED':
      return 'IDLE';
    default:
      return null;
  }
}

function harnessStateFromChangeSetStatus(status: string | undefined | null): HarnessPublicState | null {
  switch (status) {
    case 'PENDING_APPROVAL':
    case 'PARTIALLY_APPROVED':
    case 'APPROVED':
      return 'WAITING_APPROVAL';
    case 'APPLIED':
      return 'RECENTLY_DONE';
    case 'REJECTED':
      return 'ERROR';
    case 'CHANGES_REQUESTED':
      return 'WAITING_APPROVAL';
    case 'UNDONE':
    case 'CANCELLED':
      return 'IDLE';
    default:
      return null;
  }
}

export interface OfficeState {
  // Layer 1: Durable & UI state (KHÔNG lưu tọa độ Lerp thay đổi theo frame)
  agentsById: Record<string, AgentRecord>;
  agentIds: string[];
  pipelines: PipelineRecord[];
  selectedAgentId: string | null;
  loadingInitial: boolean;
  initialError: string | null;

  auth: AuthSession | null;
  connectionStatus: 'connecting' | 'connected' | 'disconnected';
  roomMode: 'guests' | 'agents';
  visitCode: string | null;
  guestSession: string | null;
  guestName: string;
  tourActive: boolean;
  selectedReactionTool: ReactionType | null;
  reactionNotice: string | null;

  activeBubbles: Record<string, ActiveBubble>;
  activeEmotes: Record<string, { emote: AgentEmotePayload['emote']; startedAt: number; expiresAt: number }>;
  harnessStatusByAgentId: Record<string, HarnessAgentStatus>;
  harnessRefreshNonce: number;
  adminSection: string | null;
  minimapOpen: boolean;
  emoteWheelOpen: boolean;
  jukebox: CafeJukeboxPayload;
  handoffEffects: Record<string, HandoffVisualEffect>;
  reactions: FloatingReaction[];
  reactionCountsByAgentId: Record<string, AgentReactionCounts>;
  guestComments: GuestCommentItem[];
  guestHistorySyncInFlight: boolean;
  guestHistoryDirtyDuringSync: boolean;
  guestHistorySyncSeq: number;
  systemBanner: SystemBanner | null;
  notifications: SystemNotificationItem[];
  unreadNotifications: number;
  unreadChats: number;
  activityFeed: ActivityFeedItem[];
  chatLogs: ChatLogItem[];
  chatHistory: ChatHistoryItem[];
  notificationHistory: NotificationHistoryItem[];
  chatHistoryCursor: string | null;
  notificationHistoryCursor: string | null;
  chatHistoryLoading: boolean;
  notificationHistoryLoading: boolean;

  cameraPreset: CameraPresetKey;
  cameraRequestNonce: number;
  focusAgentNonce: number;
  showConnectionLines: boolean;
  autoRotate: boolean;
  dayMode: boolean;
  sidePanelOpen: boolean;
  activeMemberTab: MemberTabKey;

  setInitialData: (agents: AgentRecord[], pipelines: PipelineRecord[]) => void;
  setLoadingError: (err: string | null) => void;
  upsertPipeline: (pipeline: PipelineRecord) => void;
  applyPipelineUpdate: (payload: PipelineUpdatePayload) => void;
  applyAgentUpdate: (payload: AgentUpdatePayload) => void;
  applyAgentAction: (payload: AgentActionPayload) => void;
  applyAgentEmote: (payload: AgentEmotePayload) => void;
  clearAgentEmote: (agentId: string) => void;
  applyHarnessPublic: (payload: HarnessPublicPayload) => void;
  applyHarnessStatusSnapshot: (rows: HarnessPublicStatusRow[]) => void;
  refreshHarnessStatus: () => Promise<void>;
  setAdminSection: (section: string | null) => void;
  applyChatBubble: (payload: AgentBubblePayload) => void;
  setMinimapOpen: (open: boolean) => void;
  setEmoteWheelOpen: (open: boolean) => void;
  applyCafeJukebox: (payload: CafeJukeboxPayload) => void;
  applyChatMessage: (payload: ChatMessagePayload) => void;
  applyPipelineHandoff: (payload: PipelineHandoffPayload) => void;
  applySystemNotify: (payload: SystemNotifyPayload) => void;
  applyGuestReaction: (payload: GuestReactionPayload) => void;
  applyGuestComment: (payload: GuestCommentPayload) => void;
  beginGuestHistorySync: () => number;
  applyGuestHistorySnapshot: (
    seq: number,
    summaryByAgentId: Record<string, AgentReactionCounts>,
    comments: Array<{ id: string; guestName: string; content: string; createdAt: string }>,
  ) => boolean;
  pruneTransientOverlays: () => void;

  selectAgent: (agentId: string | null, focusCamera?: boolean) => void;
  setCameraPreset: (preset: CameraPresetKey) => void;
  toggleConnectionLines: () => void;
  toggleAutoRotate: () => void;
  toggleDayMode: () => void;
  setSidePanelOpen: (open: boolean) => void;
  setActiveMemberTab: (tab: MemberTabKey) => void;

  setConnectionStatus: (status: 'connecting' | 'connected' | 'disconnected') => void;
  setAuthSession: (session: AuthSession | null) => void;
  setGuestSession: (sessionId: string | null) => void;
  setGuestName: (name: string) => void;
  setTourActive: (active: boolean) => void;
  setSelectedReactionTool: (tool: ReactionType | null) => void;
  setReactionNotice: (msg: string | null) => void;
  addFeedItem: (actor: string, text: string, kind: ActivityFeedItem['kind']) => void;
  loadChatHistory: (token: string, reset?: boolean) => Promise<void>;
  loadNotificationHistory: (token: string, reset?: boolean) => Promise<void>;
  appendChatHistory: (items: ChatHistoryItem[], cursor: string | null) => void;
  appendNotificationHistory: (items: NotificationHistoryItem[], cursor: string | null) => void;
  setChatHistoryLoading: (loading: boolean) => void;
  setNotificationHistoryLoading: (loading: boolean) => void;
}

export const useOfficeStore = create<OfficeState>((set, get) => ({
  agentsById: {},
  agentIds: [],
  pipelines: [],
  selectedAgentId: null,
  loadingInitial: true,
  initialError: null,

  auth: loadSavedAuth(),
  connectionStatus: 'connecting',
  roomMode: loadSavedAuth() ? 'agents' : 'guests',
  visitCode: readVisitCodeFromUrl(),
  guestSession: null,
  guestName: loadOrCreateGuestName(),
  tourActive: false,
  selectedReactionTool: null,
  reactionNotice: null,

  activeBubbles: {},
  activeEmotes: {},
  harnessStatusByAgentId: {},
  harnessRefreshNonce: 0,
  adminSection: null,
  minimapOpen: true,
  emoteWheelOpen: false,
  jukebox: { trackId: null, playing: false, startedAt: 0, changedByAgentId: null },
  handoffEffects: {},
  reactions: [],
  reactionCountsByAgentId: {},
  guestComments: [],
  guestHistorySyncInFlight: false,
  guestHistoryDirtyDuringSync: false,
  guestHistorySyncSeq: 0,
  systemBanner: null,
  notifications: [],
  unreadNotifications: 0,
  unreadChats: 0,
  activityFeed: [],
  chatLogs: [],
  chatHistory: [],
  notificationHistory: [],
  chatHistoryCursor: null,
  notificationHistoryCursor: null,
  chatHistoryLoading: false,
  notificationHistoryLoading: false,

  cameraPreset: 'overview',
  cameraRequestNonce: 0,
  focusAgentNonce: 0,
  showConnectionLines: true,
  autoRotate: false,
  dayMode: false,
  sidePanelOpen: true,
  activeMemberTab: 'task',

  setInitialData: (agents, pipelines) => {
    const sorted = [...agents].sort((a, b) => a.deskIndex - b.deskIndex);
    const byId: Record<string, AgentRecord> = {};
    const ids: string[] = [];

    const previousAgents = get().agentsById;

    for (const ag of sorted) {
      // Giữ tư thế cafe đã biết: /api/agents không trả về tư thế, còn socket gửi lúc kết nối.
      const pending = pendingCafePoses.get(ag.id);
      const previous = previousAgents[ag.id];
      byId[ag.id] = {
        ...ag,
        cafePose: pending ? pending.pose : (previous?.cafePose ?? null),
        cafeSeatId: pending ? pending.seatId : (previous?.cafeSeatId ?? null),
        cafeItem: pending ? pending.item : (previous?.cafeItem ?? null),
      };
      ids.push(ag.id);
      transientPositionStore.seed(ag.id, ag.position);
    }

    pendingCafePoses.clear();

    const currentAuth = get().auth;
    const validAuth = currentAuth && byId[currentAuth.agentId] ? currentAuth : null;
    if (currentAuth && !validAuth) {
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
      } catch {
        // ignore
      }
    }

    const currentSelected = get().selectedAgentId;
    const director = sorted.find((a) => a.role === AgentRole.DIRECTOR);
    const nextSelected =
      currentSelected && byId[currentSelected]
        ? currentSelected
        : validAuth?.agentId || director?.id || ids[0] || null;

    set((state) => ({
      agentsById: byId,
      agentIds: ids,
      pipelines,
      selectedAgentId: nextSelected,
      auth: validAuth,
      roomMode: validAuth ? 'agents' : 'guests',
      loadingInitial: false,
      initialError: null,
      activityFeed:
        state.activityFeed.length > 0
          ? state.activityFeed
          : [
              {
                id: makeUid('feed'),
                time: nowTimeStr(),
                actor: 'Hệ thống',
                text: `Đã nạp ${sorted.length} agent và ${pipelines.length} dây chuyền từ server`,
                kind: 'info',
              },
            ],
    }));
  },

  setLoadingError: (err) => set({ loadingInitial: false, initialError: err }),

  upsertPipeline: (pipeline) =>
    set((state) => {
      const exists = state.pipelines.some((p) => p.id === pipeline.id);
      const next = exists
        ? state.pipelines.map((p) => (p.id === pipeline.id ? pipeline : p))
        : [pipeline, ...state.pipelines];
      return { pipelines: next };
    }),

  applyPipelineUpdate: (payload) =>
    set((state) => ({
      pipelines: state.pipelines.map((p) =>
        p.id === payload.pipelineId
          ? {
              ...p,
              currentStep: payload.currentStep,
              status: payload.status,
            }
          : p,
      ),
    })),

  applyAgentUpdate: (payload) => {
    if (payload.position) {
      transientPositionStore.setTarget(payload.agentId, payload.position);
    }

    set((state) => {
      const existing = state.agentsById[payload.agentId];
      if (!existing) {
        if (payload.cafePose !== undefined) {
          pendingCafePoses.set(payload.agentId, {
            pose: payload.cafePose ?? null,
            seatId: payload.cafeSeatId ?? null,
            item: payload.cafeItem ?? null,
          });
        }
        return state;
      }

      const statusChanged = existing.status !== payload.status;
      const actionChanged = existing.currentAction !== payload.currentAction;
      const hasPosition = Boolean(payload.position);
      const poseChanged =
        (existing.cafePose ?? null) !== (payload.cafePose ?? null) ||
        (existing.cafeSeatId ?? null) !== (payload.cafeSeatId ?? null) ||
        (existing.cafeItem ?? null) !== (payload.cafeItem ?? null);
      if (!statusChanged && !actionChanged && !hasPosition && !poseChanged) {
        return state;
      }

      const updated: AgentRecord = {
        ...existing,
        status: payload.status,
        currentAction: payload.currentAction,
        ...(payload.position ? { position: payload.position } : {}),
        cafePose: payload.cafePose ?? null,
        cafeSeatId: payload.cafeSeatId ?? null,
        cafeItem: payload.cafeItem ?? null,
      };

      const roleName = getRoleLabel(updated);
      const nextFeed =
        statusChanged || payload.currentAction.startsWith('Đang di chuyển')
          ? [
              {
                id: makeUid('feed'),
                time: nowTimeStr(),
                actor: roleName,
                text: payload.currentAction || `chuyển sang ${payload.status}`,
                kind: 'status' as const,
              },
              ...state.activityFeed,
            ].slice(0, 25)
          : state.activityFeed;

      return {
        agentsById: {
          ...state.agentsById,
          [payload.agentId]: updated,
        },
        activityFeed: nextFeed,
      };
    });
  },

  applyAgentAction: (payload) => {
    if (payload.anim === 'Walking') {
      transientPositionStore.markWalkingHint(payload.agentId, 2400);
    }

    set((state) => {
      const nextBubbles = { ...state.activeBubbles };
      if (payload.text && payload.text.trim()) {
        nextBubbles[payload.agentId] = {
          text: payload.text.trim(),
          anim: payload.anim,
          expiresAt: Date.now() + 4200,
        };
      }
      return { activeBubbles: nextBubbles };
    });
  },

  applyAgentEmote: (payload) =>
    set((state) => ({
      activeEmotes: {
        ...state.activeEmotes,
        [payload.agentId]: {
          emote: payload.emote,
          startedAt: payload.startedAt,
          expiresAt: payload.startedAt + payload.durationMs,
        },
      },
    })),

  applyHarnessPublic: (payload) => {
    const agentId = payload?.agentId;
    if (!agentId) return;
    let nextState: HarnessPublicState | null = null;
    if (payload.kind === 'run') nextState = harnessStateFromRunStatus(payload.status);
    else if (payload.kind === 'changeset') nextState = harnessStateFromChangeSetStatus(payload.status);
    else if (payload.kind === 'approval') {
      if (payload.status === 'APPROVED' || payload.status === 'PARTIALLY_APPROVED') nextState = 'WAITING_APPROVAL';
      else if (payload.status === 'REJECTED') nextState = 'ERROR';
    }
    if (!nextState) return;
    set((state) => {
      const prev = state.harnessStatusByAgentId[agentId];
      const changed = !prev || prev.state !== nextState;
      const now = Date.now();
      return {
        harnessStatusByAgentId: {
          ...state.harnessStatusByAgentId,
          [agentId]: {
            state: nextState as HarnessPublicState,
            label: HARNESS_LABEL[nextState as HarnessPublicState],
            since: prev?.since ?? null,
            updatedAt: now,
            bubbleText: changed ? HARNESS_BUBBLE[nextState as HarnessPublicState] || null : prev?.bubbleText ?? null,
            bubbleExpiresAt: changed ? now + 5200 : prev?.bubbleExpiresAt ?? null,
          },
        },
        harnessRefreshNonce: state.harnessRefreshNonce + 1,
      };
    });
  },

  applyHarnessStatusSnapshot: (rows) => {
    if (!Array.isArray(rows) || rows.length === 0) return;
    set((state) => {
      const now = Date.now();
      const next = { ...state.harnessStatusByAgentId };
      for (const row of rows) {
        const prev = next[row.agentId];
        const changed = !prev || prev.state !== row.state;
        next[row.agentId] = {
          state: row.state,
          label: row.label || HARNESS_LABEL[row.state] || 'Rảnh',
          since: row.since ?? null,
          updatedAt: now,
          bubbleText: changed ? HARNESS_BUBBLE[row.state] || null : prev?.bubbleText ?? null,
          bubbleExpiresAt: changed ? now + 5200 : prev?.bubbleExpiresAt ?? null,
        };
      }
      return { harnessStatusByAgentId: next };
    });
  },

  refreshHarnessStatus: async () => {
    try {
      const { fetchHarnessPublicStatus } = await import('../services/harnessApi');
      const rows = await fetchHarnessPublicStatus();
      get().applyHarnessStatusSnapshot(rows);
    } catch {
      // Mất kết nối: giữ nguyên trạng thái cũ, không giả lập run mới.
    }
  },

  setAdminSection: (adminSection) => set({ adminSection }),

  // WASD hủy emote đang diễn ngay ở tầng store (không chờ hết hạn 2,6 giây mới dọn).
  clearAgentEmote: (agentId) =>
    set((state) => {
      if (!state.activeEmotes[agentId]) return state;
      const next = { ...state.activeEmotes };
      delete next[agentId];
      return { activeEmotes: next };
    }),

  applyChatBubble: (payload) =>
    set((state) => {
      // Server chỉ gửi tin riêng cho người gửi/người nhận; giữ thêm lớp lọc phía client.
      if (payload.isPrivate && !state.auth) return state;
      return {
        activeBubbles: {
          ...state.activeBubbles,
          [payload.agentId]: {
            text: payload.text,
            anim: 'Talking' as const,
            expiresAt: Date.now() + CHAT_BUBBLE_DURATION_MS,
          },
        },
      };
    }),

  setMinimapOpen: (open) => set({ minimapOpen: open }),
  setEmoteWheelOpen: (open) => set({ emoteWheelOpen: open }),

  applyCafeJukebox: (payload) => set({ jukebox: payload }),

  applyChatMessage: (payload) =>
    set((state) => {
      // Quy tắc riêng tư: khách không xem tin nhắn riêng tư giữa 2 agent
      if (!state.auth && payload.toAgentId !== null) {
        return state;
      }

      const sender = state.agentsById[payload.fromAgentId];
      const receiver = payload.toAgentId ? state.agentsById[payload.toAgentId] : undefined;
      const senderName = getRoleLabel(sender);
      const targetText = receiver ? `→ ${getRoleLabel(receiver)}` : '(Cả văn phòng)';

      // Không đặt bong bóng ở đây: bong bóng chat gần đã đi qua AGENT_BUBBLE (đã cắt 80 ký tự),
      // đặt lại ở đây sẽ ghi đè bằng toàn bộ nội dung.
      const nextBubbles = state.activeBubbles;

      const nextChatLogs: ChatLogItem[] = [
        ...state.chatLogs,
        {
          id: makeUid('chat'),
          time: nowTimeStr(true),
          fromAgentId: payload.fromAgentId,
          toAgentId: payload.toAgentId,
          content: payload.content,
        },
      ].slice(-80);

      const nextFeed: ActivityFeedItem[] = [
        {
          id: makeUid('feed'),
          time: nowTimeStr(),
          actor: `${senderName} ${targetText}`,
          text: `"${payload.content}"`,
          kind: 'chat' as const,
        },
        ...state.activityFeed,
      ].slice(0, 25);

      const shouldCountUnread = state.activeMemberTab !== 'chat' || !state.sidePanelOpen;

      return {
        activeBubbles: nextBubbles,
        chatLogs: nextChatLogs,
        unreadChats: shouldCountUnread ? state.unreadChats + 1 : 0,
        activityFeed: nextFeed,
      };
    }),

  applyPipelineHandoff: (payload) =>
    set((state) => {
      const now = Date.now();
      const expiresAt = now + 5500;
      const nextEffects: Record<string, HandoffVisualEffect> = {
        ...state.handoffEffects,
        [payload.fromAgentId]: {
          kind: 'source',
          fromAgentId: payload.fromAgentId,
          toAgentId: payload.toAgentId,
          stepTitle: payload.stepTitle,
          expiresAt,
        },
      };

      if (payload.toAgentId) {
        nextEffects[payload.toAgentId] = {
          kind: 'target',
          fromAgentId: payload.fromAgentId,
          toAgentId: payload.toAgentId,
          stepTitle: payload.stepTitle,
          expiresAt,
        };
      }

      const nextAgents = { ...state.agentsById };
      const fromAgent = nextAgents[payload.fromAgentId];
      if (fromAgent && fromAgent.status !== AgentStatus.OFFLINE) {
        nextAgents[payload.fromAgentId] = {
          ...fromAgent,
          status: AgentStatus.IDLE,
          currentAction: `Đã bàn giao '${payload.stepTitle}'`,
        };
      }

      const toAgent = payload.toAgentId ? nextAgents[payload.toAgentId] : undefined;
      if (toAgent && toAgent.status !== AgentStatus.OFFLINE) {
        nextAgents[payload.toAgentId!] = {
          ...toAgent,
          currentAction: `📥 Nhận bàn giao từ ${payload.from || getRoleLabel(fromAgent)}`,
        };
      }

      const fromLabel = payload.from || getRoleLabel(fromAgent);
      const toLabel = payload.to || getRoleLabel(toAgent);

      const nextFeed: ActivityFeedItem[] = [
        {
          id: makeUid('feed'),
          time: nowTimeStr(),
          actor: 'Chuyển giao',
          text: payload.toAgentId
            ? `${fromLabel} → ${toLabel} (${payload.stepTitle})`
            : `${fromLabel} hoàn tất bước cuối '${payload.stepTitle}'`,
          kind: 'handoff' as const,
        },
        ...state.activityFeed,
      ].slice(0, 25);

      return {
        agentsById: nextAgents,
        handoffEffects: nextEffects,
        activityFeed: nextFeed,
      };
    }),

  applySystemNotify: (payload) =>
    set((state) => {
      const category = (payload as any).category as string | undefined;
      // Người dùng có thể tắt/bật từng loại thông báo (mặc định bật).
      if (category && getNotifyPrefs()[category] === false) {
        return state;
      }
      const feedKind: ActivityFeedItem['kind'] =
        payload.kind === 'handoff' ? 'handoff' : payload.kind === 'success' ? 'success' : 'info';

      const notifItem: SystemNotificationItem = {
        id: makeUid('notif'),
        time: nowTimeStr(true),
        text: payload.text,
        kind: payload.kind,
        category,
        groupedCount: (payload as any).groupedCount,
      };

      const nextFeed: ActivityFeedItem[] = [
        {
          id: makeUid('feed'),
          time: nowTimeStr(),
          actor: 'Thông báo',
          text: payload.text,
          kind: feedKind,
        },
        ...state.activityFeed,
      ].slice(0, 25);

      const shouldCountUnread =
        state.activeMemberTab !== 'notifications' || !state.sidePanelOpen;

      return {
        systemBanner: {
          id: makeUid('banner'),
          text: payload.text,
          kind: payload.kind,
          expiresAt: Date.now() + 6500,
        },
        notifications: [notifItem, ...state.notifications].slice(0, 50),
        unreadNotifications: shouldCountUnread ? state.unreadNotifications + 1 : 0,
        activityFeed: nextFeed,
      };
    }),

  applyGuestReaction: (payload) =>
    set((state) => {
      const anchor = payload.targetAgentId
        ? transientPositionStore.getCurrentOrFallback(payload.targetAgentId, payload.position)
        : payload.position;

      const reaction: FloatingReaction = {
        id: makeUid('react'),
        reactionType: payload.reactionType,
        targetAgentId: payload.targetAgentId || null,
        position: anchor,
        expiresAt: Date.now() + 2400,
      };

      const targetName = payload.targetAgentId
        ? getRoleLabel(state.agentsById[payload.targetAgentId])
        : 'văn phòng';

      const nextCounts = { ...state.reactionCountsByAgentId };
      if (payload.targetAgentId) {
        const cur = nextCounts[payload.targetAgentId] || emptyReactionCounts();
        nextCounts[payload.targetAgentId] = {
          ...cur,
          [payload.reactionType]: (cur[payload.reactionType] || 0) + 1,
        };
      }

      const nextFeed: ActivityFeedItem[] = [
        {
          id: makeUid('feed'),
          time: nowTimeStr(),
          actor: 'Khách tham quan',
          text: `thả ${REACTION_EMOJI[payload.reactionType] || '✨'} tới ${targetName}`,
          kind: 'guest' as const,
        },
        ...state.activityFeed,
      ].slice(0, 25);

      return {
        reactions: [...state.reactions.slice(-15), reaction],
        reactionCountsByAgentId: nextCounts,
        activityFeed: nextFeed,
        ...(state.guestHistorySyncInFlight ? { guestHistoryDirtyDuringSync: true } : {}),
      };
    }),

  applyGuestComment: (payload) =>
    set((state) => {
      const commentItem: GuestCommentItem = {
        id: makeUid('gcomment'),
        time: nowTimeStr(true),
        guestName: payload.guestName,
        content: payload.content,
      };

      return {
        guestComments: [commentItem, ...state.guestComments].slice(0, 60),
        ...(state.guestHistorySyncInFlight ? { guestHistoryDirtyDuringSync: true } : {}),
        activityFeed: [
          {
            id: makeUid('feed'),
            time: nowTimeStr(),
            actor: payload.guestName,
            text: payload.content,
            kind: 'guest' as const,
          },
          ...state.activityFeed,
        ].slice(0, 25),
      };
    }),

  beginGuestHistorySync: () => {
    const nextSeq = get().guestHistorySyncSeq + 1;
    set({
      guestHistorySyncSeq: nextSeq,
      guestHistorySyncInFlight: true,
      guestHistoryDirtyDuringSync: false,
    });
    return nextSeq;
  },

  applyGuestHistorySnapshot: (seq, summaryByAgentId, comments) => {
    const state = get();
    if (seq !== state.guestHistorySyncSeq) return true;
    const dirty = state.guestHistoryDirtyDuringSync;

    const normalizedCounts: Record<string, AgentReactionCounts> = {};
    for (const [agentId, raw] of Object.entries(summaryByAgentId)) {
      normalizedCounts[agentId] = {
        [ReactionType.HEART]: Number(raw[ReactionType.HEART] || 0),
        [ReactionType.CLAP]: Number(raw[ReactionType.CLAP] || 0),
        [ReactionType.COFFEE]: Number(raw[ReactionType.COFFEE] || 0),
        [ReactionType.FIRE]: Number(raw[ReactionType.FIRE] || 0),
      };
    }

    const mappedComments: GuestCommentItem[] = comments.map((c) => ({
      id: c.id,
      time: formatIsoTime(c.createdAt),
      guestName: c.guestName,
      content: c.content,
    }));

    set({
      reactionCountsByAgentId: normalizedCounts,
      guestComments: mappedComments.slice(0, 60),
      guestHistorySyncInFlight: false,
      guestHistoryDirtyDuringSync: false,
    });

    return !dirty;
  },

  pruneTransientOverlays: () =>
    set((state) => {
      const now = Date.now();
      let changed = false;

      const nextBubbles: Record<string, ActiveBubble> = {};
      for (const [k, v] of Object.entries(state.activeBubbles)) {
        if (v.expiresAt > now) nextBubbles[k] = v;
        else changed = true;
      }
      const nextEmotes: Record<string, { emote: AgentEmotePayload['emote']; startedAt: number; expiresAt: number }> = {};
      for (const [k, v] of Object.entries(state.activeEmotes)) {
        if (v.expiresAt > now) nextEmotes[k] = v;
        else changed = true;
      }
      let nextHarness = state.harnessStatusByAgentId;
      for (const [agentId, hs] of Object.entries(state.harnessStatusByAgentId)) {
        if (hs.bubbleText && hs.bubbleExpiresAt && hs.bubbleExpiresAt <= now) {
          if (nextHarness === state.harnessStatusByAgentId) nextHarness = { ...state.harnessStatusByAgentId };
          nextHarness[agentId] = { ...hs, bubbleText: null, bubbleExpiresAt: null };
          changed = true;
        }
      }

      const nextHandoffs: Record<string, HandoffVisualEffect> = {};
      for (const [k, v] of Object.entries(state.handoffEffects)) {
        if (v.expiresAt > now) nextHandoffs[k] = v;
        else changed = true;
      }

      const nextReactions = state.reactions.filter((r) => r.expiresAt > now);
      if (nextReactions.length !== state.reactions.length) changed = true;

      const nextBanner =
        state.systemBanner && state.systemBanner.expiresAt <= now ? null : state.systemBanner;
      if (nextBanner !== state.systemBanner) changed = true;

      if (!changed) return state;
      return {
        activeBubbles: nextBubbles,
        activeEmotes: nextEmotes,
        harnessStatusByAgentId: nextHarness,
        handoffEffects: nextHandoffs,
        reactions: nextReactions,
        systemBanner: nextBanner,
      };
    }),

  selectAgent: (agentId, focusCamera = true) =>
    set((state) => ({
      selectedAgentId: agentId,
      tourActive: focusCamera ? false : state.tourActive,
      focusAgentNonce: focusCamera ? state.focusAgentNonce + 1 : state.focusAgentNonce,
    })),

  setCameraPreset: (preset) =>
    set((state) => ({
      cameraPreset: preset,
      tourActive: false,
      cameraRequestNonce: state.cameraRequestNonce + 1,
    })),

  toggleConnectionLines: () =>
    set((state) => ({ showConnectionLines: !state.showConnectionLines })),

  toggleAutoRotate: () => set((state) => ({ autoRotate: !state.autoRotate })),

  toggleDayMode: () => set((state) => ({ dayMode: !state.dayMode })),

  setSidePanelOpen: (open) =>
    set((state) => ({
      sidePanelOpen: open,
      unreadChats: open && state.activeMemberTab === 'chat' ? 0 : state.unreadChats,
      unreadNotifications:
        open && state.activeMemberTab === 'notifications' ? 0 : state.unreadNotifications,
    })),

  setActiveMemberTab: (tab) =>
    set((state) => ({
      activeMemberTab: tab,
      unreadChats: tab === 'chat' ? 0 : state.unreadChats,
      unreadNotifications: tab === 'notifications' ? 0 : state.unreadNotifications,
    })),

  setConnectionStatus: (connectionStatus) => set({ connectionStatus }),

  setAuthSession: (auth) => {
    // Đổi tài khoản / đăng xuất: trả quyền điều khiển tay về cho server.
    const previousAgentId = get().auth?.agentId;
    if (previousAgentId && previousAgentId !== auth?.agentId) {
      transientPositionStore.clearManual(previousAgentId);
    }
    try {
      if (auth) sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(auth));
      else sessionStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    set({
      auth,
      roomMode: auth ? 'agents' : 'guests',
      ...(auth ? { guestSession: null } : {}),
      activeMemberTab: 'task',
      tourActive: false,
      selectedReactionTool: null,
      ...(auth ? {} : { unreadChats: 0, unreadNotifications: 0 }),
    });
  },

  setGuestSession: (guestSession) => set({ guestSession }),

  setGuestName: (rawName) => {
    const clean = rawName.trim().slice(0, 30) || 'Khách tham quan';
    try {
      sessionStorage.setItem(GUEST_NAME_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    set({ guestName: clean });
  },

  setTourActive: (tourActive) => set({ tourActive }),

  setSelectedReactionTool: (selectedReactionTool) => set({ selectedReactionTool }),

  setReactionNotice: (reactionNotice) => set({ reactionNotice }),

  addFeedItem: (actor, text, kind) =>
    set((state) => ({
      activityFeed: [
        { id: makeUid('feed'), time: nowTimeStr(), actor, text, kind },
        ...state.activityFeed,
      ].slice(0, 25),
    })),

  loadChatHistory: async (token: string, reset = false) => {
    const state = get();
    if (state.chatHistoryLoading) return;
    if (reset) {
      set({ chatHistory: [], chatHistoryCursor: null });
    }
    set({ chatHistoryLoading: true });
    try {
      const { fetchChatHistory } = await import('../services/api');
      const items = await fetchChatHistory(token, 50, state.chatHistoryCursor || undefined);
      get().appendChatHistory(items, items.length === 50 ? items[items.length - 1]?.createdAt : null);
    } catch (e) {
      console.error('Failed to load chat history:', e);
    } finally {
      set({ chatHistoryLoading: false });
    }
  },

  loadNotificationHistory: async (token: string, reset = false) => {
    const state = get();
    if (state.notificationHistoryLoading) return;
    if (reset) {
      set({ notificationHistory: [], notificationHistoryCursor: null });
    }
    set({ notificationHistoryLoading: true });
    try {
      const { fetchNotificationHistory } = await import('../services/api');
      const items = await fetchNotificationHistory(token, 50, state.notificationHistoryCursor || undefined);
      get().appendNotificationHistory(items, items.length === 50 ? items[items.length - 1]?.createdAt : null);
    } catch (e) {
      console.error('Failed to load notification history:', e);
    } finally {
      set({ notificationHistoryLoading: false });
    }
  },

  appendChatHistory: (items: ChatHistoryItem[], cursor: string | null) =>
    set((state) => {
      if (!items || items.length === 0) return state;
      const existingIds = new Set(state.chatHistory.map((c) => c.id));
      const newItems = items.filter((c) => !existingIds.has(c.id));
      return {
        chatHistory: [...state.chatHistory, ...newItems],
        chatHistoryCursor: cursor,
      };
    }),

  appendNotificationHistory: (items: NotificationHistoryItem[], cursor: string | null) =>
    set((state) => {
      if (!items || items.length === 0) return state;
      const existingIds = new Set(state.notificationHistory.map((n) => n.id));
      const newItems = items.filter((n) => !existingIds.has(n.id));
      return {
        notificationHistory: [...state.notificationHistory, ...newItems],
        notificationHistoryCursor: cursor,
      };
    }),

  setChatHistoryLoading: (chatHistoryLoading: boolean) => set({ chatHistoryLoading }),

  setNotificationHistoryLoading: (notificationHistoryLoading: boolean) => set({ notificationHistoryLoading }),
}));
