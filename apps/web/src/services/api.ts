import { AgentRole, StepStatus } from '@clb/shared';
import { API_BASE_URL } from '../config/env';
import {
  AgentReactionCounts,
  AgentRecord,
  AuthSession,
  PipelineRecord,
  PipelineStepRecord,
} from '../types/office';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { message?: string | string[]; error?: string };
      if (Array.isArray(errBody?.message)) message = errBody.message.join(', ');
      else if (errBody?.message) message = errBody.message;
      else if (errBody?.error) message = errBody.error;
    } catch {
      // fallback to HTTP status
    }
    throw new Error(`[${res.status}] ${message}`);
  }

  return res.json() as Promise<T>;
}

export function fetchAgents(): Promise<AgentRecord[]> {
  return requestJson<AgentRecord[]>(`${API_BASE_URL}/agents`);
}

export function fetchPipelines(token?: string | null): Promise<PipelineRecord[]> {
  return requestJson<PipelineRecord[]>(`${API_BASE_URL}/pipelines`, {
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

export function fetchPipelineById(
  pipelineId: string,
  token?: string | null,
): Promise<PipelineRecord> {
  return requestJson<PipelineRecord>(`${API_BASE_URL}/pipelines/${pipelineId}`, {
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });
}

export interface GuestReactionSummaryResponse {
  byAgentId: Record<string, AgentReactionCounts & { total?: number }>;
  totalReactions: number;
  asOf: string;
}

export interface GuestCommentHistoryItem {
  id: string;
  guestName: string;
  content: string;
  createdAt: string;
}

export function fetchGuestReactionSummary(): Promise<GuestReactionSummaryResponse> {
  return requestJson<GuestReactionSummaryResponse>(`${API_BASE_URL}/guests/reactions/summary`);
}

export function fetchGuestComments(limit = 50): Promise<GuestCommentHistoryItem[]> {
  return requestJson<GuestCommentHistoryItem[]>(`${API_BASE_URL}/guests/comments?limit=${limit}`);
}

interface WebLoginResponse {
  token: string;
  agentId: string;
  agent: {
    id: string;
    role: AgentRole;
    realUserName: string;
    deskIndex: number;
    avatarModel: string;
    status: string;
  };
}

export async function loginWithMemberCode(memberCode: string): Promise<AuthSession> {
  const cleanCode = memberCode.trim().toUpperCase();
  const data = await requestJson<WebLoginResponse>(`${API_BASE_URL}/auth/web-login`, {
    method: 'POST',
    body: JSON.stringify({ memberCode: cleanCode }),
  });

  return {
    token: data.token,
    agentId: data.agentId,
    role: data.agent.role,
    memberCode: cleanCode,
    displayName: data.agent.realUserName,
  };
}

// Telegram Login Widget types
export interface TelegramAuthData {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: number;
  hash: string;
}

export async function loginWithTelegram(authData: TelegramAuthData): Promise<AuthSession> {
  const data = await requestJson<WebLoginResponse>(`${API_BASE_URL}/auth/telegram-login`, {
    method: 'POST',
    body: JSON.stringify({ authData }),
  });

  return {
    token: data.token,
    agentId: data.agentId,
    role: data.agent.role,
    memberCode: '', // Not used for Telegram login
    displayName: data.agent.realUserName,
  };
}

export function buildOutputPayload(rawNote: string): Record<string, unknown> {
  const note = rawNote.trim();
  const payload: Record<string, unknown> = {
    via: 'web',
    ...(note ? { note } : {}),
  };
  if (/^https?:\/\/\S+/i.test(note)) {
    payload.link = note;
  }
  return payload;
}

export function reportStepDone(
  pipelineId: string,
  stepId: string,
  token: string,
  outputPayload: unknown,
): Promise<PipelineRecord> {
  return requestJson<PipelineRecord>(
    `${API_BASE_URL}/pipelines/${pipelineId}/steps/${stepId}/report-done`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ outputPayload }),
    },
  );
}

export function completeStep(
  pipelineId: string,
  stepId: string,
  token: string,
  outputPayload: unknown,
): Promise<PipelineRecord> {
  return requestJson<PipelineRecord>(
    `${API_BASE_URL}/pipelines/${pipelineId}/steps/${stepId}/complete`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ outputPayload }),
    },
  );
}

/**
 * Tôn trọng luồng 2 pha RUNNING -> AWAITING_HUMAN -> COMPLETED:
 * Nếu bước đang ở RUNNING thì gọi report-done trước rồi mới gọi complete.
 */
export async function completeStepTwoPhase(
  pipelineId: string,
  step: Pick<PipelineStepRecord, 'id' | 'status'>,
  token: string,
  rawNote: string,
): Promise<PipelineRecord> {
  const outputPayload = buildOutputPayload(rawNote);
  if (step.status === StepStatus.RUNNING) {
    await reportStepDone(pipelineId, step.id, token, outputPayload);
  }
  return completeStep(pipelineId, step.id, token, outputPayload);
}

export function rejectStep(
  pipelineId: string,
  stepId: string,
  token: string,
  reason: string,
): Promise<PipelineRecord> {
  return requestJson<PipelineRecord>(
    `${API_BASE_URL}/pipelines/${pipelineId}/steps/${stepId}/reject`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason }),
    },
  );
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

export function fetchChatHistory(
  token: string,
  limit = 50,
  cursor?: string,
): Promise<ChatHistoryItem[]> {
  const url = new URL(`${API_BASE_URL}/pipelines/chat-history`);
  url.searchParams.set('limit', String(limit));
  if (cursor) url.searchParams.set('cursor', cursor);
  return requestJson<ChatHistoryItem[]>(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
}

export function fetchNotificationHistory(
  token: string,
  limit = 50,
  cursor?: string,
): Promise<NotificationHistoryItem[]> {
  const url = new URL(`${API_BASE_URL}/pipelines/notification-history`);
  url.searchParams.set('limit', String(limit));
  if (cursor) url.searchParams.set('cursor', cursor);
  return requestJson<NotificationHistoryItem[]>(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ========== ADMIN API ==========

export interface AdminAgentSummary {
  id: string;
  role: string;
  realUserName: string;
  deskIndex: number;
  status: string;
  currentAction: string;
  lastActive: string;
  position: { x: number; z: number };
  telegramUserId: string | null;
}

export interface AdminGuestSummary {
  session: string;
  firstSeen: string;
  lastSeen: string;
  interactionCount: number;
  reactions: Record<string, number>;
  comments: number;
}

export interface AdminPipelineSummary {
  id: string;
  title: string;
  description: string | null;
  currentStep: number;
  status: string;
  steps: Array<{
    id: string;
    stepOrder: number;
    title: string;
    status: string;
    assignedAgentId: string;
    assignedAgentRole: string;
    startedAt: string | null;
    completedAt: string | null;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSystemStats {
  agents: { total: number; byStatus: Record<string, number>; byRole: Record<string, number> };
  guests: { uniqueSessions: number; totalInteractions: number };
  pipelines: { total: number };
  notifications: { pending: number };
  messages: { chat: number };
}

export interface AdminBackupInfo {
  filename: string;
  size: number;
  createdAt: string;
  recordCounts: Record<string, number>;
}

export function fetchAdminAgents(token?: string): Promise<AdminAgentSummary[]> {
  return requestJson<AdminAgentSummary[]>(`${API_BASE_URL}/admin/agents`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export function fetchAdminGuests(token?: string): Promise<AdminGuestSummary[]> {
  return requestJson<AdminGuestSummary[]>(`${API_BASE_URL}/admin/guests`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export function fetchAdminStats(token?: string): Promise<AdminSystemStats> {
  return requestJson<AdminSystemStats>(`${API_BASE_URL}/admin/stats`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export function fetchCompletedPipelines(token?: string): Promise<AdminPipelineSummary[]> {
  return requestJson<AdminPipelineSummary[]>(`${API_BASE_URL}/admin/pipelines/completed`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export function fetchAdminBackups(token?: string): Promise<AdminBackupInfo[]> {
  return requestJson<AdminBackupInfo[]>(`${API_BASE_URL}/admin/backups`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

export interface AdminUpdateAgentResponse {
  id: string;
  role: string;
  realUserName: string;
  telegramUserId: string | null;
}

export function adminUpdateAgent(
  role: string,
  realUserName: string,
  telegramUserId?: string,
  token?: string,
): Promise<AdminUpdateAgentResponse> {
  return requestJson<AdminUpdateAgentResponse>(`${API_BASE_URL}/admin/agents/${role}/assign`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ realUserName, telegramUserId }),
  });
}

export interface AdminRegenerateCodeResponse {
  code: string;
  agentRole: string;
}

export function adminRegenerateCode(role: string, token?: string): Promise<AdminRegenerateCodeResponse> {
  return requestJson<AdminRegenerateCodeResponse>(`${API_BASE_URL}/admin/agents/${role}/regenerate-code`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

export interface AdminRotateAllCodesResponse {
  rotated: number;
  codes: Array<{ agentRole: string; code: string }>;
}

export function adminRotateAllMemberCodes(token?: string): Promise<AdminRotateAllCodesResponse> {
  return requestJson<AdminRotateAllCodesResponse>(`${API_BASE_URL}/admin/member-codes/rotate-all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ========== CONTENT FILES (knowledge.md / content-log.md của bot Content) ==========
export type ContentFileKey = 'knowledge' | 'content-log';

export interface ContentFileResponse {
  name: string;
  content: string;
  updatedAt: string;
  size: number;
}

export interface ContentFileSaveResponse extends ContentFileResponse {
  backup: string | null;
}

function authHeaders(token?: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function fetchContentFile(
  key: ContentFileKey,
  token?: string | null,
): Promise<ContentFileResponse> {
  return requestJson<ContentFileResponse>(`${API_BASE_URL}/admin/content-files/${key}`, {
    headers: authHeaders(token),
  });
}

export function saveKnowledgeContent(
  content: string,
  token?: string | null,
): Promise<ContentFileSaveResponse> {
  return requestJson<ContentFileSaveResponse>(`${API_BASE_URL}/admin/content-files/knowledge`, {
    method: 'PUT',
    headers: authHeaders(token),
    body: JSON.stringify({ content }),
  });
}

export async function downloadContentFile(
  key: ContentFileKey,
  token?: string | null,
): Promise<{ filename: string; size: number }> {
  const res = await fetch(`${API_BASE_URL}/admin/content-files/${key}/download`, {
    headers: authHeaders(token),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (typeof body?.message === 'string') message = body.message;
    } catch {
      // giữ message mặc định
    }
    throw new Error(`[${res.status}] ${message}`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = match?.[1] || `${key}.md`;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return { filename, size: blob.size };
}
