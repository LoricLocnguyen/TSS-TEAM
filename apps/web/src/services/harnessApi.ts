import { HarnessPublicStatusRow } from '@clb/shared';
import { API_BASE_URL } from '../config/env';

function headers(token?: string | null, extra?: Record<string, string>): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(extra || {}),
  };
}

export async function harnessRequest<T>(
  path: string,
  opts: { token?: string | null; method?: string; body?: unknown; idempotencyKey?: string } = {},
): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: opts.method || 'GET',
    headers: headers(opts.token, opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : undefined),
    ...(opts.body !== undefined ? { body: JSON.stringify(opts.body) } : {}),
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { message?: string | string[]; error?: string };
      if (Array.isArray(errBody?.message)) message = errBody.message.join(', ');
      else if (errBody?.message) message = errBody.message;
      else if (errBody?.error) message = errBody.error;
    } catch {
      // fallback
    }
    throw new Error(`[${res.status}] ${message}`);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function qs(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function newIdempotencyKey(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

// ===== Công khai =====
export function fetchHarnessPublicStatus(): Promise<HarnessPublicStatusRow[]> {
  return harnessRequest<HarnessPublicStatusRow[]>('/harness/public/status');
}

// ===== Tổng quan / runs / trace =====
export function fetchHarnessOverview(token?: string | null): Promise<any> {
  return harnessRequest('/harness/overview', { token });
}

export function listHarnessRuns(
  token?: string | null,
  params: { status?: string; agentId?: string; from?: string; to?: string; limit?: number } = {},
): Promise<any[]> {
  return harnessRequest(`/harness/runs${qs(params)}`, { token });
}

export function getHarnessRun(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/harness/runs/${id}`, { token });
}

export function cancelHarnessRun(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/harness/runs/${id}/cancel`, { token, method: 'POST', body: {} });
}

export function listHarnessTraces(token?: string | null, params: { runId?: string; limit?: number } = {}): Promise<any[]> {
  return harnessRequest(`/harness/traces${qs(params)}`, { token });
}

// ===== Change sets =====
export function listHarnessChangeSets(
  token?: string | null,
  params: { status?: string; riskLevel?: string; agentId?: string; limit?: number } = {},
): Promise<any[]> {
  return harnessRequest(`/harness/change-sets${qs(params)}`, { token });
}

export function getHarnessChangeSet(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}`, { token });
}

export function approveHarnessChangeSet(
  token: string | null | undefined,
  id: string,
  body: { mode?: 'full' | 'partial'; itemKeys?: string[]; reason?: string },
  idempotencyKey?: string,
): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}/approve`, {
    token,
    method: 'POST',
    body,
    idempotencyKey: idempotencyKey || newIdempotencyKey(),
  });
}

export function rejectHarnessChangeSet(
  token: string | null | undefined,
  id: string,
  reason: string,
  idempotencyKey?: string,
): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}/reject`, {
    token,
    method: 'POST',
    body: { reason },
    idempotencyKey: idempotencyKey || newIdempotencyKey(),
  });
}

export function requestHarnessChanges(
  token: string | null | undefined,
  id: string,
  reason: string,
  idempotencyKey?: string,
): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}/request-changes`, {
    token,
    method: 'POST',
    body: { reason },
    idempotencyKey: idempotencyKey || newIdempotencyKey(),
  });
}

export function applyHarnessChangeSet(
  token: string | null | undefined,
  id: string,
  idempotencyKey?: string,
): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}/apply`, {
    token,
    method: 'POST',
    body: {},
    idempotencyKey: idempotencyKey || newIdempotencyKey(),
  });
}

export function undoHarnessChangeSet(
  token: string | null | undefined,
  id: string,
  idempotencyKey?: string,
): Promise<any> {
  return harnessRequest(`/harness/change-sets/${id}/undo`, {
    token,
    method: 'POST',
    body: {},
    idempotencyKey: idempotencyKey || newIdempotencyKey(),
  });
}

// ===== Registry =====
export function listHarnessAgents(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/agents', { token });
}

export function updateHarnessAgent(token: string | null | undefined, id: string, body: Record<string, unknown>): Promise<any> {
  return harnessRequest(`/harness/agents/${id}`, { token, method: 'PUT', body });
}

export function listHarnessSkills(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/skills', { token });
}

export function updateHarnessSkill(token: string | null | undefined, id: string, body: Record<string, unknown>): Promise<any> {
  return harnessRequest(`/harness/skills/${id}`, { token, method: 'PUT', body });
}

export function listHarnessTools(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/tools', { token });
}

export function listHarnessModelRoutes(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/model-routes', { token });
}

export function fetchAgentSummary(token: string | null | undefined, agentId: string): Promise<any> {
  return harnessRequest(`/harness/agents/${agentId}/summary`, { token });
}

// ===== Budget / cost =====
export function listHarnessBudgets(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/budgets', { token });
}

export function upsertHarnessBudget(token: string | null | undefined, body: Record<string, unknown>): Promise<any> {
  return harnessRequest('/harness/budgets', { token, method: 'PUT', body });
}

export function listHarnessCosts(token?: string | null, params: { agentId?: string; limit?: number } = {}): Promise<any[]> {
  return harnessRequest(`/harness/costs${qs(params)}`, { token });
}

// ===== ProjectMemory =====
export function listHarnessMemory(token?: string | null): Promise<any[]> {
  return harnessRequest('/harness/memory', { token });
}

export function createHarnessMemory(token: string | null | undefined, body: Record<string, unknown>): Promise<any> {
  return harnessRequest('/harness/memory', { token, method: 'POST', body });
}

export function importKnowledgeSample(token: string | null | undefined): Promise<any> {
  return harnessRequest('/harness/memory/import-knowledge', { token, method: 'POST', body: {} });
}

export function updateHarnessMemory(token: string | null | undefined, id: string, body: Record<string, unknown>): Promise<any> {
  return harnessRequest(`/harness/memory/${id}`, { token, method: 'PUT', body });
}

export function approveHarnessMemory(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/harness/memory/${id}/approve`, { token, method: 'POST', body: {} });
}

export function archiveHarnessMemory(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/harness/memory/${id}/archive`, { token, method: 'POST', body: {} });
}

// ===== Audit =====
export function listHarnessAuditLogs(
  token?: string | null,
  params: { actorId?: string; action?: string; targetType?: string; from?: string; to?: string; limit?: number } = {},
): Promise<any[]> {
  return harnessRequest(`/harness/audit-logs${qs(params)}`, { token });
}
