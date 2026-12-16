const DEFAULT_DEV_JWT_SECRET = 'clb-ai-agent-dev-secret-change-in-prod';
const WEAK_JWT_SECRETS = new Set([
  DEFAULT_DEV_JWT_SECRET,
  'change-me-in-production',
  'secret',
  'jwt-secret',
  'test-jwt-secret',
  'your_jwt_secret_here',
  'changeme',
]);

export function isProductionEnv(): boolean {
  return (process.env.NODE_ENV || '').toLowerCase() === 'production';
}

/**
 * Kiểm tra cấu hình JWT lúc khởi động.
 * - Production: thiếu secret, secret yếu/mặc định hoặc ngắn hơn 32 ký tự => từ chối chạy.
 * - Dev/test: cho phép mặc định nhưng cảnh báo rõ nếu đang dùng secret yếu.
 * Trả về secret sẽ dùng, hoặc ném lỗi trong production.
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const raw = (env.JWT_SECRET || '').trim();
  const secret = raw || DEFAULT_DEV_JWT_SECRET;
  const weak = !raw || raw.length < 32 || WEAK_JWT_SECRETS.has(raw);

  if (isProductionEnv()) {
    if (weak) {
      throw new Error(
        '[Auth] Từ chối khởi động ở production: JWT_SECRET thiếu hoặc quá yếu (cần chuỗi ngẫu nhiên tối thiểu 32 ký tự, không dùng giá trị mặc định).',
      );
    }
    return secret;
  }

  if (weak) {
    // Chỉ cảnh báo ở local/dev/test; không bao giờ in giá trị secret.
    console.warn(
      '[Auth] CẢNH BÁO: JWT_SECRET đang thiếu/yếu hoặc dùng giá trị mặc định cho dev. Chỉ dùng cho local, không dùng production.',
    );
  }
  return secret;
}
