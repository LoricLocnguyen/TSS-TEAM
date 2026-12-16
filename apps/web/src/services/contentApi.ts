import { harnessRequest, newIdempotencyKey } from './harnessApi';

function qs(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

export function listContentEntries(token: string | null | undefined, params: Record<string, unknown> = {}): Promise<any[]> {
  return harnessRequest(`/content/entries${qs(params)}`, { token });
}

export function createContentEntry(token: string | null | undefined, body: Record<string, unknown>): Promise<any> {
  return harnessRequest('/content/entries', { token, method: 'POST', body, idempotencyKey: newIdempotencyKey() });
}

export function getContentEntry(token: string | null | undefined, id: string): Promise<any> {
  return harnessRequest(`/content/entries/${id}`, { token });
}

export function updateContentEntry(token: string | null | undefined, id: string, body: Record<string, unknown>): Promise<any> {
  return harnessRequest(`/content/entries/${id}`, { token, method: 'PUT', body });
}

export function moveContentEntry(token: string | null | undefined, id: string, body: Record<string, unknown>): Promise<any> {
  return harnessRequest(`/content/entries/${id}/move`, { token, method: 'POST', body });
}

export function critiqueContentEntry(token: string | null | undefined, id: string, body: Record<string, unknown> = {}): Promise<any> {
  return harnessRequest(`/content/entries/${id}/critique`, { token, method: 'POST', body });
}

export function fetchContentCalendar(token: string | null | undefined, params: Record<string, unknown> = {}): Promise<any> {
  return harnessRequest(`/content/calendar${qs(params)}`, { token });
}

export function fetchContentFilters(token: string | null | undefined): Promise<any> {
  return harnessRequest('/content/filters', { token });
}

export function suggestContentPlan(token: string | null | undefined, body: Record<string, unknown>): Promise<any> {
  return harnessRequest('/content/plan/suggest', { token, method: 'POST', body });
}

export function bulkApproveContent(token: string | null | undefined, body: Record<string, unknown>): Promise<any> {
  return harnessRequest('/content/bulk-approve', { token, method: 'POST', body });
}

export function createContentCaptionRun(
  token: string | null | undefined,
  body: { agentId: string; brief: string; title?: string; channel?: string; targetId?: string },
): Promise<any> {
  return harnessRequest('/harness/runs', { token, method: 'POST', body: { ...body, skillKey: 'content.caption' }, idempotencyKey: newIdempotencyKey() });
}
