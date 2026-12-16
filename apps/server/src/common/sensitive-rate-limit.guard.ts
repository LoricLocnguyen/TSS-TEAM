import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { RateLimitService, resolveSensitiveLimit } from './rate-limit.service';

/**
 * Guard toàn cục: chặn spam login, tạo run, duyệt/apply/undo và rotate mã thành viên.
 * Key = bucket + IP. Không đụng tới các API xem văn phòng của guest.
 */
@Injectable()
export class SensitiveRateLimitGuard implements CanActivate {
  constructor(private readonly rateLimit: RateLimitService) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest();
    const limit = resolveSensitiveLimit(req.method, req.originalUrl || req.url || '');
    if (!limit) return true;

    const ip = String(req.ip || req.socket?.remoteAddress || 'unknown');
    const result = this.rateLimit.check(`${limit.bucket}:${ip}`, limit.limit, 60_000);
    if (!result.allowed) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: 'RATE_LIMITED: quá nhiều yêu cầu, thử lại sau ít phút.',
          retryAfterSec: result.retryAfterSec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
