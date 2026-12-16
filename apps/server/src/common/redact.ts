/**
 * Che secret trong chuỗi và object trước khi ghi log/trace/audit.
 * Không bao giờ in giá trị secret ra console hay trả về API.
 */
const SECRET_KEY_PATTERN = /(secret|token|password|passwd|authorization|api[_-]?key|cookie|session)/i;

function collectSecretValues(): string[] {
  const keys = [
    'JWT_SECRET',
    'BRIDGE_SECRET',
    'TELEGRAM_BOT_TOKEN',
    'TELEGRAM_WEBHOOK_SECRET',
    'TELEGRAM_CONTENT_BOT_TOKEN',
    'FREELLM_API_KEY',
    'DATABASE_URL',
  ];
  const values: string[] = [];
  for (const key of keys) {
    const raw = process.env[key];
    if (!raw) continue;
    values.push(raw);
    if (key === 'DATABASE_URL') {
      // Che cả phần mật khẩu nằm trong chuỗi kết nối
      const m = raw.match(/:\/\/[^:]+:([^@]+)@/);
      if (m && m[1] && m[1].length >= 4) values.push(decodeURIComponent(m[1]), m[1]);
    }
  }
  return values.filter((v) => v.length >= 4).sort((a, b) => b.length - a.length);
}

export function redactString(input: string): string {
  if (!input) return input;
  let out = input;
  for (const secret of collectSecretValues()) {
    if (!secret) continue;
    out = out.split(secret).join('[REDACTED]');
  }
  out = out.replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer [REDACTED]');
  out = out.replace(/(postgres(?:ql)?:\/\/[^:\s]+:)[^@\s]+@/gi, '$1[REDACTED]@');
  return out;
}

export function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value).slice(0, 4000);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => redactValue(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export function maskSecretForLog(value: string | undefined | null): string {
  if (!value) return 'empty';
  // Chỉ trả về độ dài và 4 ký tự đầu dạng băm, không trả secret thật.
  const len = value.length;
  return `len=${len}`;
}
