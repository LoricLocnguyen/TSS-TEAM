import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { redactValue } from '../common/redact';

export interface AuditInput {
  actorId?: string | null;
  actorRole?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditInput): Promise<void> {
    const safeMetadata = input.metadata ? (redactValue(input.metadata) as Record<string, unknown>) : undefined;
    const model = (this.prisma as unknown as { auditLog?: { create: (args: unknown) => Promise<unknown> } }).auditLog;
    if (!model?.create) {
      // Trường hợp test dùng Prisma mock không có bảng audit: không làm hỏng luồng chính.
      this.logger.debug(`[Audit fallback] ${input.action} ${input.targetType}${input.targetId ? ':' + input.targetId : ''}`);
      return;
    }
    try {
      await model.create({
        data: {
          actorId: input.actorId ?? null,
          actorRole: input.actorRole ?? null,
          action: input.action,
          targetType: input.targetType,
          targetId: input.targetId ?? null,
          metadata: safeMetadata ?? undefined,
        },
      });
    } catch (err) {
      this.logger.warn(`Không ghi được audit log (${input.action}): ${(err as Error).message}`);
    }
  }
}
