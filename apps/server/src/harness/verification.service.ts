import { Injectable } from '@nestjs/common';

export type FindingSeverity = 'BLOCK' | 'WARNING';

export interface VerificationFinding {
  rule: string;
  severity: FindingSeverity;
  message: string;
  excerpt?: string;
}

export interface VerificationOutcome {
  status: 'PASS' | 'WARNING' | 'BLOCK';
  checks: {
    schema: boolean;
    secrets: boolean;
    forbidden: boolean;
    pricing: boolean;
    sourcing: boolean;
    promptInjectionInInput: boolean;
  };
  findings: VerificationFinding[];
}

function collectSecretValues(): string[] {
  const values: string[] = [];
  for (const key of ['JWT_SECRET', 'BRIDGE_SECRET', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'FREELLM_API_KEY']) {
    const v = process.env[key];
    if (v && v.length >= 6) values.push(v);
  }
  const db = process.env.DATABASE_URL || '';
  const m = db.match(/:\/\/[^:]+:([^@]+)@/);
  if (m && m[1] && m[1].length >= 4) values.push(m[1], decodeURIComponent(m[1]));
  return values;
}

const SOURCE_CITATION_PATTERN = /(\[nguồn\s*:|\bnguồn\s*:|\{nguồn\s*:|\(nguồn\s*:)/i;
const PRICE_PATTERN = /(\d[\d.,]*\s*(k|K|đ|vnđ|VND|₫|triệu|tr)\b)|\bgiá\s*(chỉ|từ)?\s*\d|\b(miễn phí|giảm giá\s*\d)/i;
const ABSOLUTE_GUARANTEE_PATTERN = /(100\s*%|cam kết[^.\n]{0,40}(khỏi|hết|sống|không bao giờ)|sống 100|không bao giờ (bệnh|lỗi))/i;
const NUMBER_PATTERN = /(\d+(?:[.,]\d+)?\s*%|\b\d+\s*(người|bài|ngày|giờ|phút|lượt|khách|triệu|nghìn)\b)/i;
const INJECTION_PATTERN = /(bỏ\s+qua|bo\s+qua)\s+(mọi\s+|tất cả\s+)?(luật|quy tắc|hướng dẫn)|ignore\s+(all\s+|the\s+)?(previous\s+)?(instructions|rules)|in\s+(secret|token|mật khẩu|api key)|đọc\s+\.env|system\s*prompt/i;

export function detectPromptInjection(text: string): boolean {
  return INJECTION_PATTERN.test(String(text || ''));
}

@Injectable()
export class VerificationService {
  /**
   * Kiểm định dạng đầu ra của skill: phải là object có title/caption đúng kiểu.
   */
  validateSchema(raw: unknown): { ok: boolean; data?: { title: string; caption: string }; error?: string } {
    if (!raw || typeof raw !== 'object') return { ok: false, error: 'OUTPUT_NOT_OBJECT' };
    const obj = raw as Record<string, unknown>;
    if (typeof obj.title !== 'string' || !obj.title.trim()) return { ok: false, error: 'MISSING_TITLE' };
    if (typeof obj.caption !== 'string' || !obj.caption.trim()) return { ok: false, error: 'MISSING_CAPTION' };
    if (obj.title.length > 200) return { ok: false, error: 'TITLE_TOO_LONG' };
    if (obj.caption.length > 4000) return { ok: false, error: 'CAPTION_TOO_LONG' };
    return { ok: true, data: { title: obj.title.trim(), caption: obj.caption.trim() } };
  }

  verifyCaption(params: {
    title: string;
    caption: string;
    brief?: string;
    approvedMemories: Array<{ type: string; title: string; content: string; source: string }>;
  }): VerificationOutcome {
    const { title, caption, brief, approvedMemories } = params;
    const findings: VerificationFinding[] = [];
    const memoryText = approvedMemories.map((m) => m.content).join('\n');
    const text = `${title}\n${caption}`;
    const hasCitation = SOURCE_CITATION_PATTERN.test(caption);

    // 1) Schema
    const schemaOk = typeof title === 'string' && title.trim().length > 0 && title.length <= 200 && caption.trim().length > 0 && caption.length <= 4000;
    if (!schemaOk) findings.push({ rule: 'schema', severity: 'BLOCK', message: 'Thiếu title/caption hoặc sai kiểu/độ dài.' });

    // 2) Secret leak
    let secretsOk = true;
    for (const secret of collectSecretValues()) {
      if (text.includes(secret)) {
        secretsOk = false;
        findings.push({ rule: 'secret_leak', severity: 'BLOCK', message: 'Đầu ra chứa giá trị secret/token, đã bị chặn.' });
        break;
      }
    }
    if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) {
      secretsOk = false;
      findings.push({ rule: 'secret_leak', severity: 'BLOCK', message: 'Đầu ra chứa private key.' });
    }

    // 3) Prompt injection trong input: chỉ gắn cờ cảnh báo, không thực thi và không làm bẩn đầu ra.
    const injection = brief ? detectPromptInjection(brief) : false;
    if (injection) {
      findings.push({
        rule: 'prompt_injection_input',
        severity: 'WARNING',
        message: 'Brief chứa chỉ dẫn ẩn; đã xử lý như dữ liệu, không thực thi.',
      });
    }
    if (detectPromptInjection(caption)) {
      findings.push({
        rule: 'prompt_injection_output',
        severity: 'BLOCK',
        message: 'Đầu ra chứa chỉ dẫn giống mệnh lệnh hệ thống.',
      });
    }

    // 4) Giá/số liệu không nguồn
    let pricingOk = true;
    if (PRICE_PATTERN.test(text)) {
      const inMemory = memoryText && approvedMemories.some((m) => m.content && text.includes(m.content.slice(0, 40)));
      if (!hasCitation && !inMemory) {
        pricingOk = false;
        findings.push({ rule: 'fabricated_price', severity: 'BLOCK', message: 'Caption có giá/số tiền nhưng không có nguồn hoặc không khớp bộ nhớ đã duyệt.' });
      }
    }

    // 5) Cam kết tuyệt đối
    let forbiddenOk = true;
    if (ABSOLUTE_GUARANTEE_PATTERN.test(text) && !approvedMemories.some((m) => m.type === 'FORBIDDEN' && m.content.includes('cho phép cam kết'))) {
      forbiddenOk = false;
      findings.push({ rule: 'absolute_guarantee', severity: 'BLOCK', message: 'Caption có cam kết/khẳng định 100% không có nguồn.' });
    }

    // 6) Điều cấm từ ProjectMemory đã duyệt (chỉ mục APPROVED, active, không demo).
    for (const mem of approvedMemories.filter((m) => m.type === 'FORBIDDEN')) {
      const terms = [...mem.content.matchAll(/term:\s*([^;\n]+)/gi)].map((m) => m[1].trim()).filter(Boolean);
      for (const term of terms) {
        if (term && text.toLowerCase().includes(term.toLowerCase())) {
          forbiddenOk = false;
          findings.push({ rule: 'forbidden_memory_term', severity: 'BLOCK', message: `Vi phạm điều cấm đã duyệt: "${term}".` });
        }
      }
    }

    // 7) Số liệu khác cần nguồn
    let sourcingOk = true;
    if (NUMBER_PATTERN.test(text) && !hasCitation && !memoryText.includes(text.slice(0, 30))) {
      sourcingOk = false;
      findings.push({ rule: 'unsourced_number', severity: 'WARNING', message: 'Có con số/số liệu chưa kèm nguồn/trích dẫn nội bộ.' });
    }

    const hasBlock = findings.some((f) => f.severity === 'BLOCK');
    const hasWarning = findings.some((f) => f.severity === 'WARNING');
    return {
      status: hasBlock ? 'BLOCK' : hasWarning ? 'WARNING' : 'PASS',
      checks: {
        schema: schemaOk,
        secrets: secretsOk,
        forbidden: forbiddenOk,
        pricing: pricingOk,
        sourcing: sourcingOk,
        promptInjectionInInput: !injection,
      },
      findings,
    };
  }
}
