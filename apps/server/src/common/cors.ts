/**
 * CORS chặt: chỉ cho phép origin web local hoặc domain cấu hình trong CORS_ORIGIN.
 * Không dùng wildcard '*' cho API có credentials. Request không có Origin
 * (curl, cùng origin, health check) vẫn được phép.
 */
export const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

export function getAllowedCorsOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  const raw = (env.CORS_ORIGIN || '').trim();
  if (!raw || raw === '*') return [...DEFAULT_ALLOWED_ORIGINS];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item && item !== '*');
}

export function isCorsOriginAllowed(origin: string | undefined | null, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!origin) return true;
  return getAllowedCorsOrigins(env).includes(origin);
}

/** Dùng cho Express/Nest enableCors và Socket.io. Origin lạ bị từ chối, không nhận CORS header. */
export function corsOriginCallback(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  callback(null, isCorsOriginAllowed(origin));
}

/** Dùng cho Socket.io: origin lạ bị từ chối kết nối. */
export function socketCorsOrigin(
  origin: string | undefined,
  callback: (err: Error | null, allow?: boolean) => void,
): void {
  if (isCorsOriginAllowed(origin)) {
    callback(null, true);
  } else {
    callback(new Error('CORS_ORIGIN_NOT_ALLOWED'), false);
  }
}
