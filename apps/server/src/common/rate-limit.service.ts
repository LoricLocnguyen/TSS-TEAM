import { Injectable } from '@nestjs/common';

interface Bucket {
  timestamps: number[];
}

/**
 * Rate limit trong bộ nhớ cho các API nhạy cảm (login, tạo run, duyệt, rotate mã).
 * Không áp dụng cho API xem văn phòng công khai của guest.
 */
@Injectable()
export class RateLimitService {
  private readonly buckets = new Map<string, Bucket>();

  check(key: string, limit: number, windowMs = 60_000): { allowed: boolean; remaining: number; retryAfterSec: number } {
    const now = Date.now();
    const bucket = this.buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < windowMs);
    if (bucket.timestamps.length >= limit) {
      this.buckets.set(key, bucket);
      const oldest = bucket.timestamps[0] || now;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)),
      };
    }
    bucket.timestamps.push(now);
    this.buckets.set(key, bucket);
    return { allowed: true, remaining: Math.max(0, limit - bucket.timestamps.length), retryAfterSec: 0 };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export interface SensitiveLimit {
  bucket: string;
  limit: number;
}

function envLimit(name: string, fallback: number, env: NodeJS.ProcessEnv): number {
  const n = Number(env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/**
 * Xác định giới hạn theo method + đường dẫn. Trả null nếu không phải API nhạy cảm
 * (guest xem văn phòng, agents, pipelines, health... không bị chặn).
 */
export function resolveSensitiveLimit(
  method: string,
  rawUrl: string,
  env: NodeJS.ProcessEnv = process.env,
): SensitiveLimit | null {
  const m = (method || 'GET').toUpperCase();
  if (m !== 'POST' && m !== 'PUT' && m !== 'DELETE') return null;
  const path = (rawUrl || '').split('?')[0];

  if (m === 'POST' && (path === '/api/auth/web-login' || path === '/api/auth/telegram-login')) {
    return { bucket: 'login', limit: envLimit('RATE_LIMIT_LOGIN_PER_MIN', 15, env) };
  }
  if (m === 'POST' && path === '/api/harness/runs') {
    return { bucket: 'harness-run', limit: envLimit('RATE_LIMIT_HARNESS_RUN_PER_MIN', 20, env) };
  }
  if (m === 'POST' && /^\/api\/harness\/change-sets\/[^/]+\/(approve|reject|request-changes|apply|undo)$/.test(path)) {
    return { bucket: 'harness-approval', limit: envLimit('RATE_LIMIT_HARNESS_APPROVAL_PER_MIN', 30, env) };
  }
  if (m === 'POST' && (path === '/api/admin/member-codes/rotate-all' || /^\/api\/admin\/agents\/[^/]+\/regenerate-code$/.test(path))) {
    return { bucket: 'member-code-rotate', limit: envLimit('RATE_LIMIT_MEMBER_ROTATE_PER_MIN', 10, env) };
  }
  return null;
}
