import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { SystemNotifyCategory, SystemNotifyPayload } from '@clb/shared';
import { PrismaService } from '../prisma/prisma.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { InternalEventsService } from '../events/internal-events.service';

interface Bucket {
  lastEmitAt: number;
  pendingCount: number;
  timer: NodeJS.Timeout | null;
  text: string;
  kind: string;
  category: SystemNotifyCategory;
}

/**
 * Thông báo web có chống spam: gộp sự kiện trùng khóa trong một cửa sổ ngắn,
 * giới hạn tần suất theo category + nội dung, và chỉ đẩy Telegram cho Giám đốc
 * đã liên kết (nếu có). Không bao giờ chứa secret/token.
 */
@Injectable()
export class NotificationService implements OnModuleDestroy {
  private readonly buckets = new Map<string, Bucket>();
  private readonly lastEmit = new Map<string, number>();

  constructor(
    private readonly gateway: OfficeGateway,
    private readonly prisma: PrismaService,
    private readonly internalEvents: InternalEventsService,
  ) {}

  private windowMs(): number {
    const sec = Number(process.env.NOTIFY_THROTTLE_SEC || 60);
    return Math.max(0, Number.isFinite(sec) ? sec : 60) * 1000;
  }

  private debounceMs(): number {
    const ms = Number(process.env.NOTIFY_GROUP_MS || 0);
    return Math.max(0, Number.isFinite(ms) ? ms : 0);
  }

  notify(input: {
    key?: string;
    category?: SystemNotifyCategory;
    text: string;
    kind?: string;
    /** Tắt thông báo Telegram cho sự kiện này. */
    skipTelegram?: boolean;
  }): void {
    const category = input.category || 'general';
    const kind = input.kind || 'info';
    const text = String(input.text || '').trim().slice(0, 500);
    if (!text) return;
    const key = `${category}:${input.key || text}`;
    const now = Date.now();
    const existing = this.buckets.get(key);
    if (existing) {
      existing.pendingCount += 1;
      return;
    }
    const last = this.lastEmit.get(key) || 0;
    const wait = Math.max(0, this.windowMs() - (now - last));
    const delay = Math.max(wait, this.debounceMs());
    if (delay <= 0) {
      this.emit(key, text, kind, category, 1, input.skipTelegram);
      return;
    }
    const bucket: Bucket = {
      lastEmitAt: now,
      pendingCount: 1,
      timer: setTimeout(() => {
        const b = this.buckets.get(key);
        this.buckets.delete(key);
        if (b) this.emit(key, b.text, b.kind, b.category, b.pendingCount, input.skipTelegram);
      }, delay),
      text,
      kind,
      category,
    };
    (bucket.timer as NodeJS.Timeout | null)?.unref?.();
    this.buckets.set(key, bucket);
  }

  private emit(
    key: string,
    text: string,
    kind: string,
    category: SystemNotifyCategory,
    count: number,
    skipTelegram?: boolean,
  ): void {
    this.lastEmit.set(key, Date.now());
    const payload: SystemNotifyPayload = {
      text: count > 1 ? `${text} (×${count})` : text,
      kind,
      category,
      groupedCount: count,
    };
    try {
      this.gateway.broadcastSystemNotify(payload);
    } catch {
      // Không để lỗi phát thông báo làm hỏng nghiệp vụ.
    }
    if (!skipTelegram) void this.notifyDirectorTelegram(payload);
  }

  /** Chỉ gửi Telegram cho agent DIRECTOR đã liên kết tài khoản; không gửi cho ai khác. */
  private async notifyDirectorTelegram(payload: SystemNotifyPayload): Promise<void> {
    try {
      const p: any = this.prisma;
      if (!p?.agent?.findUnique || !p?.pendingNotification?.create) return;
      const director = await p.agent.findUnique({ where: { role: 'DIRECTOR' } });
      if (!director || !director.telegramUserId) return;
      const row = await p.pendingNotification.create({
        data: {
          targetAgentId: director.id,
          pipelineId: 'content-alerts',
          stepId: null,
          kind: `CONTENT_ALERT_${String(payload.category || 'general').toUpperCase()}`,
          message: payload.text,
          payload: { category: payload.category || 'general', groupedCount: payload.groupedCount || 1 },
        },
      });
      if (row?.id) this.internalEvents.emitNotificationCreated(row.id);
    } catch {
      // Bỏ qua nếu DB test/mock không có bảng; không làm hỏng luồng chính.
    }
  }

  /** Dùng trong test để xóa hàng đợi và trạng thái throttle. */
  reset(): void {
    for (const b of this.buckets.values()) {
      if (b.timer) clearTimeout(b.timer);
    }
    this.buckets.clear();
    this.lastEmit.clear();
  }

  onModuleDestroy(): void {
    this.reset();
  }
}
