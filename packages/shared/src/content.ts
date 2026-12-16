/** Vòng 2 — Kanban nội dung: 8 cột theo đúng thứ tự quy trình. */
export const CONTENT_STAGES = [
  'IDEA',
  'RESEARCH',
  'DRAFT',
  'VERIFY',
  'PENDING_APPROVAL',
  'APPROVED',
  'PUBLISHED',
  'MEASURED',
] as const;

export type ContentStage = (typeof CONTENT_STAGES)[number];

export const CONTENT_STAGE_LABELS: Record<ContentStage, string> = {
  IDEA: 'Ý tưởng',
  RESEARCH: 'Nghiên cứu',
  DRAFT: 'Nháp',
  VERIFY: 'Kiểm chứng',
  PENDING_APPROVAL: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  PUBLISHED: 'Đã đăng',
  MEASURED: 'Đo hiệu quả',
};

/** Thứ tự cột để kiểm tra không nhảy cóc về phía đăng bài. */
export function contentStageIndex(stage: string): number {
  return (CONTENT_STAGES as readonly string[]).indexOf(String(stage || '').toUpperCase());
}

/** Các cột được coi là "đã ra ngoài" — phải có kiểm chứng + chờ duyệt trước đó. */
export const CONTENT_PUBLISH_STAGES: readonly string[] = ['PUBLISHED', 'MEASURED'];

/** Giá trị cũ được đọc tương thích. */
export function normalizeContentStage(raw: string | null | undefined): ContentStage {
  const s = String(raw || '').toUpperCase();
  if ((CONTENT_STAGES as readonly string[]).includes(s)) return s as ContentStage;
  if (s === 'PUBLISHED_MANUAL') return 'PUBLISHED';
  if (s === 'TRASHED' || !s) return 'DRAFT';
  return 'DRAFT';
}

export interface ContentVerificationCriterion {
  key: 'knowledge' | 'no_fabrication' | 'brand_voice' | 'channel_policy' | 'cta' | 'length';
  label: string;
  passed: boolean;
  severity: 'BLOCK' | 'WARNING';
  note: string;
}

export interface ContentCritique {
  status: 'PASS' | 'WARNING' | 'BLOCK';
  score: number;
  criteria: ContentVerificationCriterion[];
  findings: Array<{ rule: string; severity: 'BLOCK' | 'WARNING'; message: string }>;
  approvedMemoryIds: string[];
  ignoredMemoryIds: string[];
  missingApprovedClbKnowledge?: boolean;
  /** Phạm vi đã chấm: nội dung đề xuất trong change set hay bản hiện tại của thẻ. */
  evaluatedScope?: 'PROPOSED_CHANGE_SET' | 'CURRENT_ENTRY';
  evaluatedChangeSetId?: string | null;
  scopeNote?: string;
  createdAt: string;
}
