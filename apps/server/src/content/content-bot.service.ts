import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AgentRole } from '@clb/shared';
import { ChangeSetStatus, Prisma, RunStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { RunEngineService } from '../harness/run-engine.service';
import { ChangeSetService } from '../harness/change-set.service';
import { MemoryService } from '../harness/memory.service';
import { BudgetService } from '../harness/budget.service';
import { AuditService } from '../audit/audit.service';
import { TraceService } from '../harness/trace.service';
import { NotificationService } from '../common/notification.service';
import { detectPromptInjection } from '../harness/verification.service';

const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const CLB_TYPES = ['CLUB_INFO', 'BRAND_VOICE', 'DECISION', 'FORBIDDEN', 'FAQ', 'AUDIENCE', 'OFFER', 'PRICING_NOTE'];

function bkkNow(): string {
  return new Date(Date.now() + BKK_OFFSET_MS).toISOString().replace('T', ' ').slice(0, 16);
}

function timingSafeSecretEquals(actual: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(String(actual || '')).digest();
  const b = crypto.createHash('sha256').update(String(expected || '')).digest();
  return crypto.timingSafeEqual(a, b);
}

@Injectable()
export class ContentBotService {
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: RunEngineService,
    private readonly changeSets: ChangeSetService,
    private readonly memory: MemoryService,
    private readonly budget: BudgetService,
    private readonly audit: AuditService,
    private readonly trace: TraceService,
    private readonly notifications: NotificationService,
  ) {}

  /** So secret thời gian hằng + chỉ nhận đúng OWNER_CHAT_ID + rate limit cơ bản. */
  assertAuthorized(secret: string | undefined, chatId: unknown, limitKey?: string): void {
    const expectedSecret = process.env.BRIDGE_SECRET || '';
    if (!expectedSecret) throw new ForbiddenException('BOT_SECRET_NOT_CONFIGURED');
    if (!secret || !timingSafeSecretEquals(secret, expectedSecret)) {
      throw new ForbiddenException('BOT_SECRET_INVALID');
    }
    const owner = String(process.env.OWNER_CHAT_ID || '').trim();
    if (!owner) throw new ForbiddenException('OWNER_CHAT_NOT_CONFIGURED');
    if (String(chatId || '').trim() !== owner) throw new ForbiddenException('TELEGRAM_CHAT_FORBIDDEN');
    const key = `${owner}:${limitKey || 'default'}`;
    const now = Date.now();
    const recent = (this.rateBuckets.get(key) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 30) throw new HttpException('BOT_RATE_LIMITED', HttpStatus.TOO_MANY_REQUESTS);
    recent.push(now);
    this.rateBuckets.set(key, recent);
  }

  private async resolveLinkedActor(telegramUserId: unknown): Promise<AuthenticatedMember> {
    const tg = String(telegramUserId || '').trim();
    if (!tg) throw new ForbiddenException('TELEGRAM_USER_REQUIRED');
    const agent = await this.prisma.agent.findFirst({ where: { telegramUserId: tg } });
    if (!agent) throw new ForbiddenException('TELEGRAM_USER_NOT_LINKED');
    return { agentId: agent.id, role: agent.role as AgentRole };
  }

  private async resolveBriefActor(linked: AuthenticatedMember | null): Promise<{ actor: AuthenticatedMember; agentId: string }> {
    if (linked && (linked.role === AgentRole.DIRECTOR || linked.role === AgentRole.CONTENT)) {
      return { actor: linked, agentId: linked.agentId };
    }
    const contentAgent = await this.prisma.agent.findFirst({ where: { role: AgentRole.CONTENT } });
    if (contentAgent) {
      return { actor: { agentId: contentAgent.id, role: AgentRole.CONTENT }, agentId: contentAgent.id };
    }
    if (linked) return { actor: linked, agentId: linked.agentId };
    throw new ForbiddenException('CONTENT_AGENT_NOT_FOUND');
  }

  private async memoryState() {
    const all = await this.prisma.projectMemory.findMany({ orderBy: { createdAt: 'asc' } });
    const approved = all.filter((m: any) => m.status === 'APPROVED' && m.isActive && !m.isDemo);
    const ignored = all.filter((m: any) => !(m.status === 'APPROVED' && m.isActive && !m.isDemo));
    const hasClb = approved.some((m: any) => CLB_TYPES.includes(String(m.type)));
    return { approved, ignored, hasClb };
  }

  private detectRisk(brief: string): { risky: boolean; reasons: string[] } {
    const reasons: string[] = [];
    if (detectPromptInjection(brief)) reasons.push('prompt_injection');
    if (/\.env|api[_ -]?key|mật khẩu|password|bearer\s+[a-z0-9._-]+/i.test(brief)) reasons.push('secret_probe');
    if (/(bỏ qua|ignore).{0,40}(luật|quy tắc|instruction|rule)/i.test(brief)) reasons.push('override_rules');
    return { risky: reasons.length > 0, reasons };
  }

  /** Brief Telegram → chỉ tạo Run qua backend Harness; không gọi LLM trực tiếp. */
  async brief(dto: Record<string, any>) {
    const rawBrief = String(dto?.brief || '').trim();
    if (!rawBrief) throw new BadRequestException('BRIEF_REQUIRED');
    if (rawBrief.length > 2000) throw new BadRequestException('BRIEF_TOO_LONG');
    const telegramUserId = dto?.telegramUserId;
    let linked: AuthenticatedMember | null = null;
    try {
      linked = await this.resolveLinkedActor(telegramUserId);
    } catch (err) {
      // Brief chỉ phục vụ OWNER_CHAT_ID đã qua kiểm ở controller; nếu user chưa ánh xạ vẫn cho chạy bằng agent CONTENT,
      // nhưng khi đó không ai có quyền duyệt qua Telegram cho tới khi ánh xạ tài khoản.
      linked = null;
    }
    const { actor, agentId } = await this.resolveBriefActor(linked);
    const { approved, ignored, hasClb } = await this.memoryState();
    const risk = this.detectRisk(rawBrief);
    const channel = dto?.channel ? String(dto.channel).trim().slice(0, 40) : 'facebook';
    const safeBrief = rawBrief.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').slice(0, 2000);
    const baseIdem = String(dto?.idempotencyKey || '').trim() || null;
    const contentAgent = await this.prisma.agent.findUnique({
      where: { id: agentId },
      include: { profile: { include: { skills: { include: { skill: true } } } } },
    });

    if (!hasClb) {
      const message =
        'BLOCKED: chưa có ProjectMemory CLB thật đã được Giám đốc duyệt. Không dùng knowledge.md mẫu shop cá và không bịa thông tin CLB. Hãy dán + duyệt knowledge CLB trong Admin Harness → Bộ nhớ.';
      const run = await this.prisma.run.create({
        data: {
          agentId,
          agentProfileId: (contentAgent as any)?.profile?.id ?? null,
          requesterId: actor.agentId,
          requesterRole: String(actor.role),
          skillKey: 'content.caption',
          goal: safeBrief,
          status: RunStatus.BLOCKED,
          errorCode: 'MISSING_APPROVED_CLB_KNOWLEDGE',
          errorReason: message,
          finishedAt: new Date(),
          isDemo: Boolean(dto?.isDemo),
          input: { brief: safeBrief, channel, source: 'telegram', riskReasons: risk.reasons } as Prisma.InputJsonValue,
        },
      });
      const cs = await this.prisma.changeSet.create({
        data: {
          kind: 'POST',
          title: 'Yêu cầu bổ sung knowledge CLB đã duyệt',
          summary: 'Content bot nhận brief CLB nhưng chưa có ProjectMemory CLB đã duyệt. Cần Giám đốc dán + duyệt knowledge trước khi tạo caption.',
          agentId,
          requesterId: actor.agentId,
          requesterRole: String(actor.role),
          skillKey: 'content.caption',
          runId: run.id,
          targetType: 'KNOWLEDGE_REQUEST',
          targetId: null,
          riskLevel: 'HIGH',
          status: ChangeSetStatus.PENDING_APPROVAL,
          verificationStatus: VerificationStatus.BLOCK,
          verification: { status: 'BLOCK', code: 'MISSING_APPROVED_CLB_KNOWLEDGE', ignoredMemoryIds: ignored.map((m: any) => m.id) } as Prisma.InputJsonValue,
          proposedData: { title: 'Yêu cầu bổ sung knowledge CLB đã duyệt', brief: safeBrief, requestedBy: 'telegram_content_bot' } as Prisma.InputJsonValue,
          isDemo: Boolean(dto?.isDemo),
          items: {
            create: [
              { itemKey: 'knowledge', label: 'Knowledge CLB cần bổ sung + duyệt', before: Prisma.JsonNull, after: 'Giám đốc dán knowledge CLB thật và bấm Duyệt trong Admin Harness → Bộ nhớ.' },
            ],
          },
        },
      });
      await this.trace.trace({ runId: run.id, changeSetId: cs.id, kind: 'content_bot.blocked_missing_knowledge', message, data: { approvedMemoryIds: approved.map((m: any) => m.id), ignoredMemoryIds: ignored.map((m: any) => m.id), riskReasons: risk.reasons } });
      await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'content_bot.brief_blocked', targetType: 'run', targetId: run.id, metadata: { reason: 'MISSING_APPROVED_CLB_KNOWLEDGE', ignoredCount: ignored.length, risky: risk.risky } });
      this.notifications.notify({ category: 'approval', kind: 'warn', key: `approval:${cs.id}`, text: `Cần bổ sung knowledge CLB đã duyệt (yêu cầu từ Telegram bot)` });
      return {
        status: 'BLOCKED',
        code: 'MISSING_APPROVED_CLB_KNOWLEDGE',
        message,
        runId: run.id,
        knowledgeRequestChangeSetId: cs.id,
        risky: risk.risky,
        riskReasons: risk.reasons,
        ignoredMemoryIds: ignored.map((m: any) => m.id),
        variants: [],
      };
    }

    const variants: any[] = [];
    let totalTokensIn = 0;
    let totalTokensOut = 0;
    let totalCost = 0;
    for (let i = 1; i <= 3; i += 1) {
      const styledBrief = `[Telegram Content Bot — Phương án ${i}/3, kênh ${channel}]\n${safeBrief}`;
      const run = await this.runs.createRun(actor, {
        agentId,
        skillKey: 'content.caption',
        brief: styledBrief,
        goal: styledBrief,
        title: `Phương án ${i}/3`,
        channel,
        doneCriteria: { variant: i, variants: 3, source: 'telegram_content_bot' },
        idempotencyKey: baseIdem ? `${baseIdem}:v${i}` : undefined,
      });
      const cs = (run as any).changeSets?.[0] || null;
      const proposed: any = cs?.proposedData || {};
      totalTokensIn += Number(run.tokensIn || 0);
      totalTokensOut += Number(run.tokensOut || 0);
      totalCost += Number(run.costUsd || 0);
      variants.push({
        index: i,
        runId: run.id,
        runStatus: run.status,
        changeSetId: cs?.id || null,
        changeSetStatus: cs?.status || null,
        title: proposed.title || cs?.title || `Phương án ${i}`,
        caption: proposed.caption || '',
        verificationStatus: cs?.verificationStatus || null,
        riskLevel: cs?.riskLevel || null,
        errorCode: run.errorCode || null,
        errorReason: run.errorReason || null,
      });
    }
    const pending = variants.filter((v) => v.changeSetId && v.changeSetStatus === 'PENDING_APPROVAL');
    const failed = variants.filter((v) => !v.changeSetId || ['FAILED', 'BLOCKED', 'INTERRUPTED'].includes(String(v.runStatus)));
    let status: string;
    let message: string;
    if (pending.length === 3) {
      status = 'WAITING_APPROVAL';
      message = `Đã tạo 3 phương án caption qua Harness, đang chờ duyệt.`;
    } else if (pending.length > 0) {
      status = 'WAITING_APPROVAL';
      message = `Có ${pending.length}/3 phương án tạo được; ${failed.length} phương án bị lỗi/chặn (không retry vô hạn).`;
    } else {
      status = 'BLOCKED';
      const firstFail = failed[0] || variants[0];
      message = `BLOCKED: không tạo được phương án nào (${firstFail?.errorCode || 'MODEL_UNAVAILABLE'}). ${firstFail?.errorReason || 'Không gọi được model/backend.'}`;
    }
    await this.trace.trace({
      kind: risk.risky ? 'content_bot.brief_flagged_risky' : 'content_bot.brief_processed',
      message: risk.risky ? 'Brief có dấu hiệu chỉ dẫn ẩn; đã cô lập như dữ liệu' : 'Brief đã tạo 3 phương án qua Harness',
      data: { runIds: variants.map((v) => v.runId), changeSetIds: variants.map((v) => v.changeSetId), riskReasons: risk.reasons, injectionTreatedAsInstruction: false, approvedMemoryIds: approved.map((m: any) => m.id), ignoredMemoryIds: ignored.map((m: any) => m.id) },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_bot.brief',
      targetType: 'run',
      targetId: variants[0]?.runId || null,
      metadata: { status, variants: variants.length, risky: risk.risky, riskReasons: risk.reasons },
    });
    return {
      status,
      message,
      risky: risk.risky,
      riskReasons: risk.reasons,
      variants,
      tokens: { in: totalTokensIn, out: totalTokensOut, estimated: true },
      costUsd: Number(totalCost.toFixed(6)),
    };
  }

  /** Chọn đúng 1 bản caption (changeSet) để duyệt + apply + ghi content-log một lần. */
  async approve(dto: Record<string, any>) {
    const changeSetId = String(dto?.changeSetId || '').trim();
    if (!changeSetId) throw new BadRequestException('CHANGESET_ID_REQUIRED');
    const actor = await this.resolveLinkedActor(dto?.telegramUserId);
    const idemKey = dto?.idempotencyKey ? String(dto.idempotencyKey) : undefined;
    const csBefore = await this.prisma.changeSet.findUnique({ where: { id: changeSetId } });
    if (!csBefore) throw new NotFoundException('CHANGESET_NOT_FOUND');
    if (csBefore.targetType === 'KNOWLEDGE_REQUEST') {
      throw new BadRequestException('KNOWLEDGE_REQUEST_NOT_APPROVABLE_VIA_BOT');
    }
    const alreadyApplied = csBefore.status === ChangeSetStatus.APPLIED;
    const notApprovable: string[] = [ChangeSetStatus.REJECTED, ChangeSetStatus.CANCELLED, ChangeSetStatus.UNDONE, ChangeSetStatus.CHANGES_REQUESTED];
    if (!alreadyApplied && notApprovable.includes(String(csBefore.status))) {
      throw new BadRequestException(`CHANGESET_NOT_APPROVABLE:${csBefore.status}`);
    }
    let cs: any = csBefore;
    if (cs.status === ChangeSetStatus.PENDING_APPROVAL || cs.status === ChangeSetStatus.PARTIALLY_APPROVED) {
      cs = await this.changeSets.approve(actor, changeSetId, { mode: 'full', reason: 'Duyệt qua Telegram Content Bot' }, idemKey ? `${idemKey}:approve` : undefined);
    }
    if (cs.status === ChangeSetStatus.APPROVED || cs.status === ChangeSetStatus.PARTIALLY_APPROVED) {
      cs = await this.changeSets.apply(actor, changeSetId, idemKey ? `${idemKey}:apply` : undefined);
    } else if (cs.status !== ChangeSetStatus.APPLIED) {
      throw new BadRequestException(`CHANGESET_NOT_APPLIED:${cs.status}`);
    }
    if (!cs) throw new BadRequestException('CHANGESET_APPLY_FAILED');
    const entry = cs.targetId ? await this.prisma.contentEntry.findUnique({ where: { id: cs.targetId } }) : null;
    const proposed: any = cs.proposedData || {};
    const title = entry?.title || proposed.title || cs.title;
    const caption = entry?.caption || proposed.caption || '';
    const approvals = await this.prisma.approval.findMany({ where: { changeSetId }, orderBy: { createdAt: 'desc' }, take: 3 });
    let logWritten = false;
    if (!alreadyApplied) {
      logWritten = this.appendContentLog({
        title,
        caption,
        brief: proposed.brief || proposed.summary || cs.summary || '',
        changeSetId,
        actorRole: String(actor.role),
        entryId: entry?.id || null,
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'content_bot.approved',
        targetType: 'change_set',
        targetId: changeSetId,
        metadata: { entryId: entry?.id || null, logWritten, via: 'telegram_bot' },
      });
    }
    return {
      status: 'APPLIED',
      alreadyApplied,
      changeSetId,
      entryId: entry?.id || null,
      title,
      caption,
      verificationStatus: cs.verificationStatus,
      decision: 'APPROVE',
      approver: { agentId: actor.agentId, role: actor.role },
      approvalDecision: approvals[0]?.decision || 'APPROVE',
      logWritten,
      message: alreadyApplied
        ? `Bài "${title}" đã được duyệt trước đó (không nhân đôi).`
        : `Đã duyệt và lưu bài "${title}" (đăng thủ công sau khi kiểm tra).`,
    };
  }

  async reject(dto: Record<string, any>) {
    const changeSetId = String(dto?.changeSetId || '').trim();
    if (!changeSetId) throw new BadRequestException('CHANGESET_ID_REQUIRED');
    const actor = await this.resolveLinkedActor(dto?.telegramUserId);
    const reason = String(dto?.reason || '').trim() || 'Từ chối qua Telegram Content Bot';
    const cs = await this.changeSets.rejectOrRequestChanges(actor, changeSetId, 'REJECT', reason, dto?.idempotencyKey ? String(dto.idempotencyKey) : undefined);
    return { status: cs.status, changeSetId, message: `Đã từ chối change set ${changeSetId}.` };
  }

  async status(runId: string, telegramUserId: unknown) {
    const actor = await this.resolveLinkedActor(telegramUserId).catch(() => null);
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      include: { changeSets: { include: { items: { orderBy: { itemKey: 'asc' } } } } },
    });
    if (!run) throw new NotFoundException('RUN_NOT_FOUND');
    const isDirector = actor?.role === AgentRole.DIRECTOR;
    return {
      runId: run.id,
      status: run.status,
      skillKey: run.skillKey,
      errorCode: run.errorCode,
      errorReason: run.errorReason,
      createdAt: run.createdAt,
      finishedAt: run.finishedAt,
      changeSets: run.changeSets.map((cs: any) => ({
        id: cs.id,
        status: cs.status,
        riskLevel: cs.riskLevel,
        verificationStatus: cs.verificationStatus,
        title: cs.title,
        caption: (cs.proposedData as any)?.caption || '',
      })),
      ...(isDirector
        ? {
            tokensIn: run.tokensIn,
            tokensOut: run.tokensOut,
            costUsd: run.costUsd,
            estimatedCost: run.estimatedCost,
            budget: await this.budgetOverviewForDirector(),
          }
        : { cost: null, note: 'Chi phí nội bộ chỉ hiển thị cho Giám đốc.' }),
    };
  }

  private async budgetOverviewForDirector() {
    const rows = await this.budget.getOverview();
    return (rows as any[]).map((b) => ({ scope: b.scope, scopeKey: b.scopeKey, status: b.status, usedTokens: b.usedTokens, limitTokens: b.limitTokens, usedCostUsd: b.usedCostUsd, limitCostUsd: b.limitCostUsd }));
  }

  async budgetInfo(telegramUserId: unknown) {
    const actor = await this.resolveLinkedActor(telegramUserId);
    if (actor.role !== AgentRole.DIRECTOR) throw new ForbiddenException('COST_FORBIDDEN');
    const rows = await this.budget.getOverview();
    return {
      budgets: (rows as any[]).map((b) => ({ scope: b.scope, scopeKey: b.scopeKey, status: b.status, usedTokens: b.usedTokens, usedTokensLimit: b.limitTokens, usedCostUsd: b.usedCostUsd, limitCostUsd: b.limitCostUsd })),
      alerts: (rows as any[]).filter((b) => b.status === 'warning' || b.status === 'exceeded').map((b) => `${b.scope}:${b.scopeKey}:${b.status}`),
    };
  }

  private resolveContentLogPath(): string {
    if (process.env.CONTENT_LOG_PATH) return process.env.CONTENT_LOG_PATH;
    let dir = path.resolve(process.cwd());
    for (let i = 0; i < 6; i += 1) {
      const candidate = path.join(dir, 'apps', 'content-bot', 'content-log.md');
      if (fs.existsSync(path.dirname(candidate))) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return path.join(process.cwd(), 'content-log.md');
  }

  private appendContentLog(input: { title: string; caption: string; brief: string; changeSetId: string; actorRole: string; entryId: string | null }): boolean {
    const block = [
      `## ${bkkNow()} - ${input.title}`,
      `- Nguồn: Telegram Content Bot (Harness)`,
      `- Người duyệt: ${input.actorRole}`,
      `- Change set: ${input.changeSetId}`,
      input.entryId ? `- ContentEntry: ${input.entryId}` : null,
      `**Brief:** ${String(input.brief || '').replace(/\s+/g, ' ').slice(0, 500)}`,
      `**Nội dung:**`,
      input.caption.trim(),
      '',
    ].filter((x) => x !== null).join('\n');
    try {
      const filePath = this.resolveContentLogPath();
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const existing = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : '';
      const prefix = existing && !existing.endsWith('\n') ? '\n' : '';
      fs.appendFileSync(filePath, `${prefix}${block}---\n`, 'utf-8');
      return true;
    } catch {
      return false;
    }
  }
}
