import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  Agent,
  AgentRole as PrismaAgentRole,
  AgentStatus as PrismaAgentStatus,
  StepStatus as PrismaStepStatus,
} from '@prisma/client';
import { Bot, Context } from 'grammy';
import {
  AGENT_ROLE_BY_KEY,
  AGENT_ROLE_LIST,
  AgentRole,
  AgentStatus,
  ChatMessagePayload,
  Vector3Position,
} from '@clb/shared';
import { AgentsService } from '../agents/agents.service';
import { InternalEventsService } from '../events/internal-events.service';
import { PipelinesService } from '../pipelines/pipelines.service';
import { IPositionStore, POSITION_STORE } from '../positions/position.store';
import { PrismaService } from '../prisma/prisma.service';
import { OfficeGateway } from '../realtime/office.gateway';

const MOVE_SPOTS: Array<{ aliases: string[]; label: string; position: Vector3Position }> = [
  {
    aliases: ['bàn họp', 'ban hop', 'phong hop', 'phòng họp', 'meeting'],
    label: 'Phòng họp',
    position: { x: 0, y: 0, z: 8.2, rotationY: 0 },
  },
  {
    aliases: ['khu nghỉ', 'khu nghi', 'lounge', 'break'],
    label: 'Khu nghỉ',
    position: { x: 11.4, y: 0, z: 8.6, rotationY: 0 },
  },
];

@Injectable()
export class TelegramService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TelegramService.name);
  private readonly awaitingLinkUsers = new Set<string>();
  private bot!: Bot<Context>;
  private hasLiveToken = false;
  private hasMockTransport = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private outboundSpy: ((chatId: string, text: string) => void | Promise<void>) | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly agentsService: AgentsService,
    private readonly pipelinesService: PipelinesService,
    private readonly gateway: OfficeGateway,
    private readonly internalEvents: InternalEventsService,
    @Inject(POSITION_STORE) private readonly positionStore: IPositionStore,
  ) {
    this.initBotInstance();
  }

  private initBotInstance(): void {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    this.hasLiveToken = Boolean(token);

    // Không bao giờ hard-code token thật; khi chưa có token dùng cấu hình cục bộ để webhook/test vẫn hoạt động
    this.bot = new Bot(token || '000000:UNCONFIGURED_PLACEHOLDER', {
      botInfo: {
        id: 0,
        is_bot: true,
        first_name: 'CLB AI Agent Bot',
        username: 'clb_ai_agent_bot',
        can_join_groups: false,
        can_read_all_group_messages: false,
        supports_inline_queries: false,
        can_connect_to_business: false,
        has_main_web_app: false,
      } as Bot<Context>['botInfo'],
    });

    this.registerHandlers();
  }

  async onModuleInit(): Promise<void> {
    if (this.hasLiveToken) {
      try {
        await this.bot.init();
        this.logger.log(`Telegram Bot đã sẵn sàng (@${this.bot.botInfo.username})`);
      } catch (err) {
        this.logger.warn(`Không thể gọi bot.init() tới Telegram API lúc khởi động: ${(err as Error).message}`);
      }
    } else {
      this.logger.warn('TELEGRAM_BOT_TOKEN chưa được cấu hình trong .env — bot chạy ở chế độ chờ token.');
    }

    this.internalEvents.on('pipeline.notification.created', ({ notificationId }: { notificationId: string }) => {
      void this.deliverPendingNotification(notificationId);
    });

    this.internalEvents.on('office.chat.message', (payload: ChatMessagePayload) => {
      void this.pushChatNotification(payload);
    });

    // Sweep dự phòng mỗi 5s cho PendingNotification chưa gửi
    this.pollTimer = setInterval(() => {
      void this.flushPendingNotifications();
    }, 5000);
    this.pollTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  /**
   * Dùng trong test tự động để bắt các tin nhắn bot gửi ra mà không cần gọi API Telegram thật.
   */
  setOutboundSpy(spy: ((chatId: string, text: string) => void | Promise<void>) | null): void {
    this.outboundSpy = spy;
    this.hasMockTransport = Boolean(spy);
  }

  getBotInfo() {
    return {
      hasLiveToken: this.hasLiveToken,
      username: this.bot?.botInfo?.username || null,
    };
  }

  async handleWebhookUpdate(update: Record<string, unknown>): Promise<void> {
    if (!update || typeof update !== 'object' || !('update_id' in update)) {
      return;
    }
    await this.bot.handleUpdate(update as unknown as Parameters<Bot<Context>['handleUpdate']>[0]);
  }

  private registerHandlers(): void {
    this.bot.catch((err) => {
      this.logger.error(`Lỗi xử lý update Telegram: ${err.message}`);
    });

    this.bot.command('start', async (ctx) => {
      const tgId = this.getTelegramUserId(ctx);
      if (!tgId) return;

      const arg = (ctx.match || '').trim();
      if (arg) {
        await this.linkAccountByCode(ctx, tgId, arg);
        return;
      }

      this.awaitingLinkUsers.add(tgId);
      await this.replyText(
        ctx,
        '👋 Chào mừng đến với Văn phòng 3D CLB AI Agent!\nVui lòng nhập mã gắn kết thành viên (ví dụ: CLB-CONTENT) để liên kết tài khoản Telegram với agent của bạn.',
      );
    });

    this.bot.command('help', async (ctx) => {
      await this.replyText(
        ctx,
        [
          '🤖 Danh sách lệnh điều khiển Agent:',
          '/start — Gắn tài khoản Telegram với agent bằng mã thành viên',
          '/status — Xem trạng thái agent & nhiệm vụ đang giữ',
          '/task — Xem chi tiết bước nhiệm vụ hiện tại',
          '/done [ghi chú/link] — Báo hoàn thành bước hiện tại',
          '/busy | /break | /idle — Đổi trạng thái agent',
          '/move <bàn họp|bàn mình|khu nghỉ> — Di chuyển agent',
          '/chat <vai trò|all> <nội dung> — Nhắn tin qua agent',
          '/help — Xem hướng dẫn này',
        ].join('\n'),
      );
    });

    this.bot.command('status', async (ctx) => {
      const agent = await this.requireLinkedAgent(ctx);
      if (!agent) return;

      const roleName = this.getRoleDisplayName(agent.role);
      const activeStep = await this.findActiveStepForAgent(agent.id);
      const taskLine = activeStep
        ? `Nhiệm vụ đang giữ: Bước ${activeStep.stepOrder} '${activeStep.title}' (${activeStep.pipeline.title})`
        : 'Hiện không giữ bước nhiệm vụ nào.';

      await this.replyText(
        ctx,
        `🤖 Agent: ${roleName}\nTrạng thái: ${agent.status}\nHành động: ${agent.currentAction}\n${taskLine}`,
      );
    });

    this.bot.command('task', async (ctx) => {
      const agent = await this.requireLinkedAgent(ctx);
      if (!agent) return;

      const step = await this.findActiveStepForAgent(agent.id);
      if (!step) {
        await this.replyText(ctx, '📭 Bạn hiện không giữ bước nhiệm vụ nào.');
        return;
      }

      const inputSummary = this.summarizeJson(step.inputPayload);
      const rejectLine = step.rejectReason ? `\n↩️ Lý do trả lại: ${step.rejectReason}` : '';
      await this.replyText(
        ctx,
        `📋 Dây chuyền: ${step.pipeline.title}\nBước ${step.stepOrder}: ${step.title} (${step.status})\nInput từ bước trước: ${inputSummary}${rejectLine}\nDùng /done [ghi chú] khi hoàn thành.`,
      );
    });

    this.bot.command('done', async (ctx) => {
      const agent = await this.requireLinkedAgent(ctx);
      if (!agent) return;

      const step = await this.findActiveStepForAgent(agent.id);
      if (!step) {
        await this.replyText(ctx, '📭 Bạn hiện không giữ bước nào.');
        return;
      }

      const note = (ctx.match || '').trim();
      const outputPayload = note ? { note, via: 'telegram' } : { via: 'telegram', completedBy: this.getRoleDisplayName(agent.role) };

      await this.pipelinesService.completeStep(
        step.pipelineId,
        step.id,
        {
          agentId: agent.id,
          role: agent.role as unknown as AgentRole,
        },
        outputPayload,
      );

      await this.replyText(ctx, `✅ Đã xác nhận hoàn thành bước '${step.title}'!`);
    });

    this.bot.command('busy', async (ctx) => {
      await this.handleStatusCommand(ctx, AgentStatus.BUSY, 'Đang tập trung làm việc');
    });

    this.bot.command('break', async (ctx) => {
      await this.handleStatusCommand(ctx, AgentStatus.BREAK, 'Đang nghỉ giải lao');
    });

    this.bot.command('idle', async (ctx) => {
      await this.handleStatusCommand(ctx, AgentStatus.IDLE, 'Đang rảnh, chờ lệnh');
    });

    this.bot.command('move', async (ctx) => {
      const agent = await this.requireLinkedAgent(ctx);
      if (!agent) return;

      const rawTarget = (ctx.match || '').trim().toLowerCase();
      if (!rawTarget) {
        await this.replyText(ctx, '⚠️ Sai cú pháp. Dùng: /move <bàn họp|bàn mình|khu nghỉ>');
        return;
      }

      let targetLabel: string | null = null;
      let targetPos: Vector3Position | null = null;

      if (['bàn mình', 'ban minh', 'bàn làm việc', 'ban lam viec', 'desk'].includes(rawTarget)) {
        const meta = AGENT_ROLE_BY_KEY[agent.role as unknown as AgentRole];
        targetLabel = 'Bàn làm việc';
        targetPos = meta.deskPosition;
      } else {
        const spot = MOVE_SPOTS.find((s) => s.aliases.includes(rawTarget));
        if (spot) {
          targetLabel = spot.label;
          targetPos = spot.position;
        }
      }

      if (!targetPos || !targetLabel) {
        await this.replyText(ctx, '⚠️ Vị trí không hợp lệ. Dùng: /move <bàn họp|bàn mình|khu nghỉ>');
        return;
      }

      const savedPos = await this.positionStore.set(agent.id, targetPos);
      const actionText = `Đang di chuyển tới ${targetLabel}`;
      await this.agentsService.touchAction(agent.id, actionText);

      this.gateway.broadcastAgentUpdate({
        agentId: agent.id,
        status: agent.status as unknown as AgentStatus,
        currentAction: actionText,
        position: savedPos,
      });
      this.gateway.broadcastAgentAction({
        agentId: agent.id,
        anim: 'Walking',
        text: actionText,
      });

      await this.replyText(ctx, `🚶 ${this.getRoleDisplayName(agent.role)} đang di chuyển tới ${targetLabel}.`);
    });

    this.bot.command('chat', async (ctx) => {
      const agent = await this.requireLinkedAgent(ctx);
      if (!agent) return;

      const raw = (ctx.match || '').trim();
      const parsed = this.parseChatArgs(raw);
      if (!parsed) {
        await this.replyText(
          ctx,
          '⚠️ Sai cú pháp. Dùng: /chat <vai trò|all> <nội dung>\nVí dụ: /chat all Chào cả nhà',
        );
        return;
      }

      let targetAgentId: string | null = null;
      let targetLabel = 'cả văn phòng';

      if (parsed.targetRole !== 'ALL') {
        const targetAgent = await this.prisma.agent.findUnique({
          where: { role: parsed.targetRole as unknown as PrismaAgentRole },
        });
        if (!targetAgent) {
          await this.replyText(ctx, '⚠️ Không tìm thấy vai trò người nhận.');
          return;
        }
        targetAgentId = targetAgent.id;
        targetLabel = this.getRoleDisplayName(targetAgent.role);
      }

      await this.prisma.chatMessage.create({
        data: {
          senderAgentId: agent.id,
          targetAgentId,
          content: parsed.content,
        },
      });

      this.gateway.broadcastChatMessage({
        fromAgentId: agent.id,
        toAgentId: targetAgentId,
        content: parsed.content,
      });
      this.gateway.broadcastAgentAction({
        agentId: agent.id,
        anim: 'Talking',
        text: parsed.content,
      });

      await this.replyText(ctx, `💬 Đã gửi tới ${targetLabel}: "${parsed.content}"`);
    });

    this.bot.on('message:text', async (ctx) => {
      const tgId = this.getTelegramUserId(ctx);
      if (!tgId) return;
      const text = (ctx.message.text || '').trim();

      if (text.startsWith('/')) {
        await this.replyText(ctx, '❓ Lệnh không hợp lệ. Gõ /help để xem danh sách lệnh.');
        return;
      }

      if (this.awaitingLinkUsers.has(tgId)) {
        await this.linkAccountByCode(ctx, tgId, text);
        return;
      }

      const linked = await this.prisma.agent.findUnique({ where: { telegramUserId: tgId } });
      if (!linked) {
        await this.replyText(
          ctx,
          '⚠️ Tài khoản của bạn chưa gắn kết với agent nào. Gõ /start rồi nhập mã thành viên (vd: CLB-CONTENT).',
        );
        return;
      }

      await this.replyText(ctx, 'ℹ️ Hãy dùng lệnh bắt đầu bằng / (gõ /help để xem danh sách lệnh).');
    });
  }

  private async handleStatusCommand(ctx: Context, status: AgentStatus, defaultAction: string): Promise<void> {
    const agent = await this.requireLinkedAgent(ctx);
    if (!agent) return;

    const updated = await this.agentsService.updateStatus(agent.id, status, defaultAction);
    const position = await this.positionStore.ensureDefault(agent.id, agent.role as unknown as AgentRole);

    this.gateway.broadcastAgentUpdate({
      agentId: updated.id,
      status,
      currentAction: updated.currentAction,
      position,
    });

    await this.replyText(ctx, `✅ ${this.getRoleDisplayName(agent.role)} đã chuyển sang trạng thái ${status}.`);
  }

  private async linkAccountByCode(ctx: Context, tgId: string, rawCode: string): Promise<void> {
    const code = rawCode.trim().toUpperCase();
    const record = await this.prisma.memberCode.findUnique({
      where: { code },
      include: { agent: true },
    });

    if (!record || !record.agent) {
      this.awaitingLinkUsers.add(tgId);
      await this.replyText(
        ctx,
        `❌ Mã gắn kết "${rawCode.trim()}" không đúng. Vui lòng kiểm tra lại và nhập mã hợp lệ (ví dụ: CLB-CONTENT):`,
      );
      return;
    }

    const targetAgent = record.agent;
    const previousTgIdOnTarget = targetAgent.telegramUserId;

    // 1 tài khoản Telegram chỉ gắn với 1 agent; 1 agent chỉ gắn 1 tài khoản Telegram
    const previouslyLinkedAgent = await this.prisma.agent.findUnique({
      where: { telegramUserId: tgId },
    });

    await this.prisma.$transaction(async (tx) => {
      if (previouslyLinkedAgent && previouslyLinkedAgent.id !== targetAgent.id) {
        await tx.agent.update({
          where: { id: previouslyLinkedAgent.id },
          data: { telegramUserId: null },
        });
      }
      await tx.agent.update({
        where: { id: targetAgent.id },
        data: { telegramUserId: tgId },
      });
    });

    this.awaitingLinkUsers.delete(tgId);

    const roleName = this.getRoleDisplayName(targetAgent.role);
    let extraNotice = '';
    if (previousTgIdOnTarget && previousTgIdOnTarget !== tgId) {
      extraNotice = '\n⚠️ Lưu ý: Agent này trước đó gắn với tài khoản khác và đã được ghi đè sang bạn.';
      await this.sendTelegramText(
        previousTgIdOnTarget,
        `⚠️ Agent ${roleName} vừa được gắn sang tài khoản Telegram mới, liên kết cũ của bạn đã được gỡ.`,
      );
    } else if (previouslyLinkedAgent && previouslyLinkedAgent.id !== targetAgent.id) {
      extraNotice = `\nℹ️ Đã chuyển liên kết từ ${this.getRoleDisplayName(previouslyLinkedAgent.role)} sang ${roleName}.`;
    }

    await this.replyText(
      ctx,
      `✅ Gắn kết thành công! Bạn đang điều khiển agent ${roleName} (${targetAgent.realUserName}).${extraNotice}\nGõ /help để xem các lệnh điều khiển.`,
    );
  }

  private async requireLinkedAgent(ctx: Context): Promise<Agent | null> {
    const tgId = this.getTelegramUserId(ctx);
    if (!tgId) return null;

    const agent = await this.prisma.agent.findUnique({
      where: { telegramUserId: tgId },
    });

    if (!agent) {
      await this.replyText(
        ctx,
        '⚠️ Bạn chưa gắn kết tài khoản Telegram với agent nào.\nHãy gõ /start và nhập mã gắn kết (ví dụ: CLB-CONTENT) để bắt đầu.',
      );
      return null;
    }
    return agent;
  }

  private async findActiveStepForAgent(agentId: string) {
    return this.prisma.taskStep.findFirst({
      where: {
        assignedAgentId: agentId,
        status: {
          in: [PrismaStepStatus.RUNNING, PrismaStepStatus.AWAITING_HUMAN],
        },
        pipeline: {
          status: 'RUNNING',
        },
      },
      orderBy: [{ startedAt: 'asc' }, { stepOrder: 'asc' }],
      include: {
        pipeline: true,
      },
    });
  }

  async deliverPendingNotification(notificationId: string): Promise<void> {
    const notif = await this.prisma.pendingNotification.findUnique({
      where: { id: notificationId },
      include: { targetAgent: true },
    });
    if (!notif || notif.consumedByTelegram) return;

    const tgId = notif.targetAgent?.telegramUserId;
    if (!tgId) return;

    const delivered = await this.sendTelegramText(tgId, notif.message);
    if (delivered) {
      await this.prisma.pendingNotification.update({
        where: { id: notif.id },
        data: { consumedByTelegram: true },
      });

      // Nếu dây chuyền hoàn thành, báo thêm cho Giám đốc (nếu Giám đốc gắn Telegram và không trùng người nhận)
      if (notif.kind === 'PIPELINE_COMPLETED') {
        const director = await this.prisma.agent.findUnique({
          where: { role: PrismaAgentRole.DIRECTOR },
        });
        if (director?.telegramUserId && director.telegramUserId !== tgId) {
          await this.sendTelegramText(director.telegramUserId, notif.message);
        }
      }
    }
  }

  async flushPendingNotifications(): Promise<void> {
    const pending = await this.prisma.pendingNotification.findMany({
      where: { consumedByTelegram: false },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    for (const item of pending) {
      await this.deliverPendingNotification(item.id);
    }
  }

  private async pushChatNotification(payload: ChatMessagePayload): Promise<void> {
    const sender = await this.prisma.agent.findUnique({ where: { id: payload.fromAgentId } });
    if (!sender) return;
    const senderName = this.getRoleDisplayName(sender.role);

    if (payload.toAgentId) {
      const target = await this.prisma.agent.findUnique({ where: { id: payload.toAgentId } });
      if (target?.telegramUserId && target.id !== sender.id) {
        await this.sendTelegramText(target.telegramUserId, `💬 Tin nhắn từ ${senderName}: ${payload.content}`);
      }
      return;
    }

    // Chat toàn văn phòng -> gửi tới tất cả thành viên đã gắn Telegram (trừ người gửi)
    const recipients = await this.prisma.agent.findMany({
      where: {
        telegramUserId: { not: null },
        id: { not: sender.id },
      },
    });
    for (const r of recipients) {
      if (r.telegramUserId) {
        await this.sendTelegramText(r.telegramUserId, `📢 ${senderName} (cả văn phòng): ${payload.content}`);
      }
    }
  }

  private async replyText(ctx: Context, text: string): Promise<void> {
    const chatId = ctx.chat?.id ? String(ctx.chat.id) : this.getTelegramUserId(ctx);
    if (!chatId) return;
    await this.sendTelegramText(chatId, text);
  }

  async sendTelegramText(chatId: string, text: string): Promise<boolean> {
    if (this.outboundSpy) {
      await this.outboundSpy(chatId, text);
    }

    if (!this.hasLiveToken) {
      if (!this.hasMockTransport) {
        this.logger.debug(`[Telegram Push skipped - no TELEGRAM_BOT_TOKEN] to=${chatId}: ${text}`);
      }
      return this.hasMockTransport;
    }

    try {
      await this.bot.api.sendMessage(chatId, text);
      return true;
    } catch (err) {
      this.logger.error(`Gửi tin Telegram tới ${chatId} thất bại: ${(err as Error).message}`);
      return false;
    }
  }

  private getTelegramUserId(ctx: Context): string | null {
    return ctx.from?.id !== undefined ? String(ctx.from.id) : null;
  }

  private getRoleDisplayName(role: string): string {
    return AGENT_ROLE_BY_KEY[role as AgentRole]?.displayName || role;
  }

  private parseChatArgs(raw: string): { targetRole: AgentRole | 'ALL'; content: string } | null {
    if (!raw) return null;
    const lower = raw.toLowerCase();

    if (/^(all|tất cả|tat ca)\s+([\s\S]+)$/i.test(raw)) {
      const m = raw.match(/^(?:all|tất cả|tat ca)\s+([\s\S]+)$/i);
      const content = m?.[1]?.trim();
      return content ? { targetRole: 'ALL', content } : null;
    }

    // So khớp theo tên vai trò tiếng Việt (có thể có dấu cách như "giám đốc", "video auto", "tech lead") hoặc enum
    const candidates: Array<{ key: string; role: AgentRole }> = [];
    for (const meta of AGENT_ROLE_LIST) {
      candidates.push({ key: meta.role.toLowerCase(), role: meta.role });
      candidates.push({ key: meta.displayName.toLowerCase(), role: meta.role });
      candidates.push({ key: this.stripAccents(meta.displayName).toLowerCase(), role: meta.role });
    }
    candidates.sort((a, b) => b.key.length - a.key.length);

    for (const c of candidates) {
      if (lower.startsWith(c.key + ' ')) {
        const content = raw.slice(c.key.length).trim();
        if (content) return { targetRole: c.role, content };
      }
    }

    return null;
  }

  private stripAccents(str: string): string {
    return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  }

  private summarizeJson(payload: unknown): string {
    if (payload === null || payload === undefined) return 'Không có';
    if (typeof payload === 'string') return payload.slice(0, 120) || 'Không có';
    try {
      const s = JSON.stringify(payload);
      return s.length > 140 ? `${s.slice(0, 137)}...` : s;
    } catch {
      return 'Dữ liệu đính kèm';
    }
  }
}
