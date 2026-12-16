import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

type IdempotencyModel = {
  findUnique: (args: { where: { key: string } }) => Promise<{ key: string; scope: string; resultJson: unknown } | null>;
  create: (args: { data: { scope: string; key: string; actorId?: string | null; resultJson?: unknown } }) => Promise<unknown>;
};

/**
 * Khóa idempotency đơn giản: cùng scope + key + actor thì chỉ chạy một lần.
 * Lưu bền trong bảng IdempotencyRecord; nếu test dùng Prisma mock không có bảng này thì dùng Map tạm.
 */
@Injectable()
export class IdempotencyService {
  private readonly memory = new Map<string, unknown>();

  constructor(private readonly prisma: PrismaService) {}

  private get model(): IdempotencyModel | undefined {
    return (this.prisma as unknown as { idempotencyRecord?: IdempotencyModel }).idempotencyRecord;
  }

  /**
   * Trả về { replayed: true, result } nếu key đã được xử lý trước đó.
   * Nếu chưa có key (undefined/rỗng) thì chỉ chạy fn như bình thường.
   */
  async execute<T>(
    scope: string,
    key: string | undefined | null,
    actorId: string | null | undefined,
    fn: () => Promise<T>,
  ): Promise<{ replayed: boolean; result: T }> {
    const cleanKey = (key || '').trim();
    if (!cleanKey) {
      return { replayed: false, result: await fn() };
    }
    const fullKey = `${scope}:${cleanKey}`;

    if (this.model) {
      try {
        const existing = await this.model.findUnique({ where: { key: fullKey } });
        if (existing) {
          return { replayed: true, result: existing.resultJson as T };
        }
      } catch {
        // Bỏ qua lỗi đọc để không chặn nghiệp vụ; sẽ chạy tuần tự bên dưới.
      }
    } else if (this.memory.has(fullKey)) {
      return { replayed: true, result: this.memory.get(fullKey) as T };
    }

    const result = await fn();

    if (this.model) {
      try {
        await this.model.create({
          data: {
            scope,
            key: fullKey,
            actorId: actorId ?? null,
            resultJson: result as unknown,
          },
        });
      } catch {
        // Hai request đồng thời: request sau sẽ đọc lại bản ghi ở lần gọi kế tiếp.
      }
    } else {
      this.memory.set(fullKey, result);
    }

    return { replayed: false, result };
  }
}
