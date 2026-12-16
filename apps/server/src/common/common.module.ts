import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuditModule } from '../audit/audit.module';
import { IdempotencyService } from './idempotency.service';
import { RateLimitService } from './rate-limit.service';
import { SensitiveRateLimitGuard } from './sensitive-rate-limit.guard';
import { NotificationService } from './notification.service';

@Global()
@Module({
  imports: [AuditModule],
  providers: [
    IdempotencyService,
    RateLimitService,
    NotificationService,
    { provide: APP_GUARD, useClass: SensitiveRateLimitGuard },
  ],
  exports: [IdempotencyService, RateLimitService, NotificationService, AuditModule],
})
export class CommonModule {}
