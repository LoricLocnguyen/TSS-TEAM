import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { redactValue } from '../common/redact';

export interface TraceInput {
  runId?: string | null;
  changeSetId?: string | null;
  kind: string;
  message?: string;
  data?: Record<string, unknown>;
}

@Injectable()
export class TraceService {
  constructor(private readonly prisma: PrismaService) {}

  async trace(input: TraceInput): Promise<void> {
    try {
      await this.prisma.traceEvent.create({
        data: {
          runId: input.runId ?? null,
          changeSetId: input.changeSetId ?? null,
          kind: input.kind,
          message: input.message ? (redactValue(input.message) as string) : null,
          data: input.data ? (redactValue(input.data) as any) : undefined,
        },
      });
    } catch {
      // Không để lỗi ghi trace làm hỏng nghiệp vụ chính; không in dữ liệu.
    }
  }
}
