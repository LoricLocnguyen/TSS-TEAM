import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AgentRole, CONTENT_STAGES, ContentCritique, ContentStage, contentStageIndex } from '@clb/shared';
import { ChangeSetStatus, Prisma, RiskLevel, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { MemoryService } from '../harness/memory.service';
import { VerificationService } from '../harness/verification.service';
import { ChangeSetService } from '../harness/change-set.service';
import { ModelClientService, ModelUnavailableError } from '../harness/model-client.service';
import { BudgetService } from '../harness/budget.service';
import { TraceService } from '../harness/trace.service';
import { NotificationService } from '../common/notification.service';

const CHANNEL_LIMITS: Record<string, number> = {
  facebook: 5000,
  tiktok: 2200,
  zalo: 2000,
  youtube: 5000,
  instagram: 2200,
  threads: 500,
  website: 6000,
  email: 8000,
};
const CTA_PATTERN = /(inbox|nhắn tin|đăng ký|tham gia|theo dõi|comment|bình luận|liên hệ|xem thêm|link ở|link dưới|truy cập|fanpage|form|điền form|tham khảo|ghé qua|ghé thăm|ghé xem|tham quan|khám phá|tìm hiểu|trải nghiệm|xem ngay)/i;
const CLICHE_PATTERN = /(chào bạn, đây là|5 lý do|bạn sẽ không tin|bí mật tuyệt đối)/i;
const BKK_OFFSET_MS = 7 * 60 * 60 * 1000;
const CLB_TYPES = ['CLUB_INFO', 'BRAND_VOICE', 'DECISION', 'FORBIDDEN', 'FAQ', 'AUDIENCE', 'OFFER', 'PRICING_NOTE'];

function bkkDateString(d = new Date()): string {
  return new Date(d.getTime() + BKK_OFFSET_MS).toISOString().slice(0, 10);
}
function bkkDayStart(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000+07:00`);
}
function addDays(dateStr: string, days: number): string {
  const d = bkkDayStart(dateStr);
  return bkkDateString(new Date(d.getTime() + days * 24 * 60 * 60 * 1000));
}
function parseDateOnly(value: string | undefined, fallback: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : fallback;
}
function isBkkOverdue(entry: { scheduledAt?: Date | string | null; status?: string | null }, now = Date.now()): boolean {
  if (!entry.scheduledAt) return false;
  if (entry.status === 'PUBLISHED' || entry.status === 'MEASURED') return false;
  return new Date(entry.scheduledAt).getTime() < now;
}

function parseJsonLoose(text: string): any {
  const cleaned = String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

export interface PlanIdea {
  title: string;
  caption: string;
  channel: string | null;
  pillar: string | null;
  reason: string;
  source: string;
  scheduledAt?: string | null;
}

@Injectable()
export class ContentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly memory: MemoryService,
    private readonly verification: VerificationService,
    private readonly changeSets: ChangeSetService,
    private readonly modelClient: ModelClientService,
    private readonly budget: BudgetService,
    private readonly trace: TraceService,
    private readonly notifications: NotificationService,
  ) {}

  // ===== Quyền & dữ liệu dùng chung =====

  private contentApproverEnabled(): boolean {
    return (process.env.HARNESS_CONTENT_APPROVER_ENABLED || '').toLowerCase() === 'true';
  }
  canPublish(actor: AuthenticatedMember): boolean {
    return actor.role === AgentRole.DIRECTOR || (actor.role === AgentRole.CONTENT && this.contentApproverEnabled());
  }
  private isDirector(actor: AuthenticatedMember): boolean {
    return actor.role === AgentRole.DIRECTOR;
  }
  private async assertCanEdit(actor: AuthenticatedMember, entry: any): Promise<any> {
    if (!entry || entry.deletedAt) throw new NotFoundException('CONTENT_ENTRY_NOT_FOUND');
    if (!this.isDirector(actor) && entry.ownerAgentId !== actor.agentId) {
      throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');
    }
    return entry;
  }

  private async actorAgent(actor: AuthenticatedMember): Promise<any> {
    return this.prisma.agent.findUnique({ where: { id: actor.agentId } });
  }

  private async memorySets() {
    const all = await this.prisma.projectMemory.findMany({ orderBy: { createdAt: 'asc' } });
    const approved = all.filter((m: any) => m.status === 'APPROVED' && m.isActive && !m.isDemo);
    const ignored = all.filter((m: any) => !(m.status === 'APPROVED' && m.isActive && !m.isDemo));
    const hasClb = approved.some((m: any) => CLB_TYPES.includes(String(m.type)));
    return { all, approved, ignored, hasClb };
  }

  private async attachOwners(entries: any[]) {
    const ids = Array.from(new Set(entries.map((e) => e.ownerAgentId).filter(Boolean)));
    if (ids.length === 0) return entries.map((e) => ({ ...e, ownerAgent: null, overdue: isBkkOverdue(e), stageIndex: contentStageIndex(e.status) }));
    const agents = await this.prisma.agent.findMany({
      where: { id: { in: ids as string[] } },
      select: { id: true, role: true, realUserName: true, deskIndex: true },
    });
    const map = new Map(agents.map((a) => [a.id, a]));
    return entries.map((e) => ({
      ...e,
      ownerAgent: e.ownerAgentId ? map.get(e.ownerAgentId) || null : null,
      overdue: isBkkOverdue(e),
      stageIndex: contentStageIndex(e.status),
    }));
  }

  private async safeAlerts() {
    try {
      await this.checkAndNotify();
    } catch {
      // Không chặn đọc danh sách nếu cảnh báo lỗi.
    }
  }

  // ===== Kanban =====

  async listEntries(actor: AuthenticatedMember, filters: Record<string, any> = {}) {
    const where: any = { deletedAt: null };
    const demo = String(filters.isDemo ?? filters.includeDemo ?? '').toLowerCase();
    if (this.isDirector(actor) && (demo === 'true' || demo === '1' || demo === 'all')) {
      if (demo !== 'all') where.isDemo = true;
    } else {
      where.isDemo = false;
    }
    if (filters.status) where.status = String(filters.status).toUpperCase();
    if (filters.channel) where.channel = String(filters.channel);
    if (filters.pillar) where.pillar = String(filters.pillar);
    if (filters.ownerAgentId) where.ownerAgentId = String(filters.ownerAgentId);
    if (filters.agentId) where.ownerAgentId = String(filters.agentId);
    if (filters.search) where.title = { contains: String(filters.search), mode: 'insensitive' };
    if (filters.from || filters.to) {
      where.scheduledAt = {};
      if (filters.from) where.scheduledAt.gte = new Date(filters.from);
      if (filters.to) where.scheduledAt.lte = new Date(filters.to);
    }
    const rows = await this.prisma.contentEntry.findMany({
      where,
      orderBy: [{ scheduledAt: 'asc' }, { updatedAt: 'desc' }],
      take: 500,
      include: { columnLogs: { orderBy: { createdAt: 'desc' }, take: 3 } },
    });
    await this.safeAlerts();
    return this.attachOwners(rows);
  }

  async getEntry(actor: AuthenticatedMember, id: string) {
    const entry = await this.prisma.contentEntry.findUnique({
      where: { id },
      include: {
        columnLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    if (!entry || entry.deletedAt) throw new NotFoundException('CONTENT_ENTRY_NOT_FOUND');
    if (entry.isDemo && !this.isDirector(actor)) throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');
    if (!this.isDirector(actor) && entry.ownerAgentId !== actor.agentId) {
      throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');
    }
    const changeSetInclude = {
      items: { orderBy: { itemKey: 'asc' as const } },
      approvals: { orderBy: { createdAt: 'desc' as const } },
      snapshots: true,
    };
    const changeSet = entry.sourceChangeSetId
      ? await this.prisma.changeSet.findUnique({
          where: { id: entry.sourceChangeSetId },
          include: changeSetInclude,
        })
      : await this.prisma.changeSet.findFirst({
          where: { targetId: entry.id, targetType: 'CONTENT_ENTRY' },
          orderBy: { createdAt: 'desc' },
          include: changeSetInclude,
        });
    const [withOwner] = await this.attachOwners([entry]);
    return { ...withOwner, changeSet };
  }

  async createEntry(actor: AuthenticatedMember, dto: Record<string, any>) {
    const title = String(dto.title || '').trim();
    if (!title) throw new BadRequestException('title là bắt buộc');
    if (title.length > 200) throw new BadRequestException('title tối đa 200 ký tự');
    let ownerAgentId = actor.agentId;
    if (dto.ownerAgentId && this.isDirector(actor)) {
      const agent = await this.prisma.agent.findUnique({ where: { id: String(dto.ownerAgentId) } });
      if (!agent) throw new BadRequestException('ownerAgentId không tồn tại');
      ownerAgentId = agent.id;
    }
    const agent = await this.actorAgent(actor);
    if (!this.isDirector(actor) && !actor.agentId) throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');
    const scheduledAt = dto.scheduledAt ? new Date(dto.scheduledAt) : null;
    if (scheduledAt && Number.isNaN(scheduledAt.getTime())) throw new BadRequestException('scheduledAt không hợp lệ');
    const created = await this.prisma.contentEntry.create({
      data: {
        title,
        channel: dto.channel ? String(dto.channel).trim() : null,
        brief: dto.brief ? String(dto.brief) : null,
        caption: dto.caption ? String(dto.caption) : '',
        status: 'IDEA',
        scheduledAt,
        pillar: dto.pillar ? String(dto.pillar).trim() : null,
        ownerAgentId,
        media: (dto.media ?? undefined) as Prisma.InputJsonValue | undefined,
        approvalStatus: 'NOT_SUBMITTED',
        dataSource: dto.dataSource ? String(dto.dataSource) : 'manual',
        isDemo: this.isDirector(actor) ? Boolean(dto.isDemo) : false,
        stableKey: `manual:${crypto.randomUUID()}`,
      },
    });
    if (agent) {
      await this.prisma.contentColumnLog.create({
        data: {
          entryId: created.id,
          fromStatus: null,
          toStatus: 'IDEA',
          actorId: actor.agentId,
          actorRole: String(actor.role),
          note: 'Tạo thẻ mới',
          isDemo: created.isDemo,
        },
      });
    } else {
      await this.prisma.contentColumnLog.create({
        data: { entryId: created.id, fromStatus: null, toStatus: 'IDEA', actorId: actor.agentId, actorRole: String(actor.role), note: 'Tạo thẻ mới', isDemo: created.isDemo },
      }).catch(() => undefined);
    }
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_entry.created',
      targetType: 'content_entry',
      targetId: created.id,
      metadata: { status: 'IDEA', isDemo: created.isDemo },
    });
    const [withOwner] = await this.attachOwners([created]);
    return withOwner;
  }

  async updateEntry(actor: AuthenticatedMember, id: string, dto: Record<string, any>) {
    const entry = await this.assertCanEdit(actor, await this.prisma.contentEntry.findUnique({ where: { id } }));
    const data: any = {};
    if (dto.title !== undefined) {
      const title = String(dto.title).trim();
      if (!title) throw new BadRequestException('title không được rỗng');
      if (title.length > 200) throw new BadRequestException('title tối đa 200 ký tự');
      data.title = title;
    }
    for (const key of ['channel', 'brief', 'pillar', 'publishedNote', 'metricsNote']) {
      if (dto[key] !== undefined) data[key] = dto[key] === null ? null : String(dto[key]);
    }
    if (dto.caption !== undefined) data.caption = String(dto.caption);
    if (dto.scheduledAt !== undefined) {
      if (dto.scheduledAt === null || dto.scheduledAt === '') data.scheduledAt = null;
      else {
        const dt = new Date(dto.scheduledAt);
        if (Number.isNaN(dt.getTime())) throw new BadRequestException('scheduledAt không hợp lệ');
        data.scheduledAt = dt;
      }
    }
    if (dto.media !== undefined) data.media = dto.media as Prisma.InputJsonValue;
    if (dto.ownerAgentId !== undefined && this.isDirector(actor)) {
      const agent = await this.prisma.agent.findUnique({ where: { id: String(dto.ownerAgentId) } });
      if (!agent) throw new BadRequestException('ownerAgentId không tồn tại');
      data.ownerAgentId = agent.id;
    }
    if (Object.keys(data).length === 0) throw new BadRequestException('Không có trường hợp lệ để cập nhật');
    const updated = await this.prisma.contentEntry.update({ where: { id }, data });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_entry.updated',
      targetType: 'content_entry',
      targetId: id,
      metadata: { fields: Object.keys(data) },
    });
    const [withOwner] = await this.attachOwners([updated]);
    return withOwner;
  }

  async moveEntry(actor: AuthenticatedMember, id: string, dto: Record<string, any>) {
    const entry = await this.assertCanEdit(
      actor,
      await this.prisma.contentEntry.findUnique({
        where: { id },
        include: { columnLogs: { orderBy: { createdAt: 'desc' }, take: 1 } },
      }),
    );
    if (entry.isDemo && !this.isDirector(actor)) throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');
    const target = String(dto.toStatus || dto.status || '').toUpperCase() as ContentStage;
    if (!(CONTENT_STAGES as readonly string[]).includes(target)) throw new BadRequestException('STAGE_INVALID');
    const current = String(entry.status || 'IDEA').toUpperCase();
    if (current === 'TRASHED') throw new BadRequestException('ENTRY_TRASHED');
    if (current === target) {
      const [same] = await this.attachOwners([entry]);
      return same;
    }
    const fromIdx = contentStageIndex(current);
    const toIdx = contentStageIndex(target);
    if (toIdx < 0) throw new BadRequestException('STAGE_INVALID');
    const forward = toIdx > fromIdx;
    const data: any = { status: target };
    const note = dto.note ? String(dto.note).slice(0, 500) : null;

    if (forward) {
      // Không nhảy cóc qua bất kỳ cột nào, đặc biệt Kiểm chứng/Chờ duyệt trước khi ra ngoài.
      if (toIdx - fromIdx > 1) {
        throw new BadRequestException('STAGE_SKIP_FORBIDDEN: phải đi qua từng cột, không nhảy cóc qua Kiểm chứng/Chờ duyệt.');
      }
      if (target === 'VERIFY') {
        if (!String(entry.caption || '').trim()) throw new BadRequestException('CAPTION_REQUIRED: cần caption trước khi vào Kiểm chứng.');
      }
      if (target === 'PENDING_APPROVAL') {
        const verification: any = entry.verification || (entry.critique as any)?.status;
        if (!verification) throw new BadRequestException('VERIFY_REQUIRED: cần chấm/kiểm chứng trước khi vào Chờ duyệt.');
        const vStatus = typeof verification === 'string' ? verification : verification.status;
        if (vStatus === 'BLOCK') throw new BadRequestException('VERIFICATION_BLOCKED: kết quả kiểm chứng đang BLOCK, sửa bài trước khi trình duyệt.');
        data.approvalStatus = 'PENDING_APPROVAL';
      }
      if (target === 'APPROVED') {
        let approved = entry.approvalStatus === 'APPROVED';
        if (!approved && entry.sourceChangeSetId) {
          const cs = await this.prisma.changeSet.findUnique({ where: { id: entry.sourceChangeSetId } });
          approved = Boolean(cs && ['APPROVED', 'PARTIALLY_APPROVED', 'APPLIED'].includes(cs.status));
        }
        if (!approved) throw new BadRequestException('APPROVAL_REQUIRED: cần change set được duyệt trước khi vào Đã duyệt.');
        data.approvalStatus = 'APPROVED';
      }
      if (target === 'PUBLISHED') {
        if (!this.canPublish(actor)) throw new ForbiddenException('PUBLISH_FORBIDDEN');
        if (dto.manual !== true) throw new BadRequestException('MANUAL_PUBLISH_REQUIRED: chưa có token kênh ngoài, Đã đăng chỉ ghi nhận thủ công.');
        const publishedNote = String(dto.publishedNote || '').trim();
        if (!publishedNote) throw new BadRequestException('PUBLISHED_NOTE_REQUIRED');
        if (entry.sourceChangeSetId) {
          const cs = await this.prisma.changeSet.findUnique({ where: { id: entry.sourceChangeSetId } });
          if (cs && !['APPROVED', 'PARTIALLY_APPROVED', 'APPLIED'].includes(cs.status)) {
            throw new BadRequestException('APPROVAL_REQUIRED');
          }
        }
        data.publishedAt = new Date();
        data.publishedMode = 'MANUAL';
        data.publishedBy = actor.agentId;
        data.publishedNote = publishedNote;
        data.dataSource = 'manual_publish';
      }
      if (target === 'MEASURED') {
        if (!this.canPublish(actor)) throw new ForbiddenException('PUBLISH_FORBIDDEN');
        if (dto.manual !== true) throw new BadRequestException('MANUAL_METRICS_REQUIRED: số liệu hiệu quả phải nhập thủ công, không giả lập.');
        const metricsNote = String(dto.metricsNote || '').trim();
        if (!metricsNote) throw new BadRequestException('METRICS_NOTE_REQUIRED');
        data.metricsNote = metricsNote;
        data.dataSource = 'manual_metrics';
      }
    } else {
      // Lùi cột: chỉ người có quyền sửa thẻ; xóa dấu đăng nếu lùi trước PUBLISHED.
      if (toIdx < contentStageIndex('PUBLISHED')) {
        data.publishedAt = null;
        data.publishedMode = null;
        data.publishedBy = null;
        data.publishedNote = entry.publishedNote ?? null;
      }
      if (toIdx <= contentStageIndex('PENDING_APPROVAL')) data.approvalStatus = 'NOT_SUBMITTED';
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.contentEntry.update({ where: { id }, data });
      await tx.contentColumnLog.create({
        data: {
          entryId: id,
          fromStatus: current,
          toStatus: target,
          actorId: actor.agentId,
          actorRole: String(actor.role),
          note: note || (target === 'PUBLISHED' ? `Đăng thủ công: ${data.publishedNote}` : null),
          isDemo: row.isDemo,
        },
      });
      return row;
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_entry.moved',
      targetType: 'content_entry',
      targetId: id,
      metadata: { from: current, to: target, manual: dto.manual === true, note },
    });
    await this.trace.trace({
      kind: 'content.column_moved',
      message: `Chuyển thẻ ${current} → ${target}`,
      data: { entryId: id, from: current, to: target, actorRole: String(actor.role) },
    });
    const [withOwner] = await this.attachOwners([updated]);
    return withOwner;
  }

  // ===== Agent phản biện (6 tiêu chí) =====

  async critiqueEntry(actor: AuthenticatedMember, id: string, dto: Record<string, any> = {}) {
    const entry = await this.assertCanEdit(actor, await this.prisma.contentEntry.findUnique({ where: { id } }));
    if (entry.isDemo && !this.isDirector(actor)) throw new ForbiddenException('CONTENT_ENTRY_FORBIDDEN');

    // Nếu thẻ có change set đang chờ duyệt/đã duyệt nhưng chưa apply, phản biện chấm nội dung
    // đề xuất trong change set thay vì caption hiện tại (thường còn trống trước apply).
    let evaluatedCs: any = null;
    if (dto.caption === undefined && dto.title === undefined) {
      const csInclude = { items: { orderBy: { itemKey: 'asc' as const } } };
      const openStatuses: ChangeSetStatus[] = [ChangeSetStatus.PENDING_APPROVAL, ChangeSetStatus.PARTIALLY_APPROVED, ChangeSetStatus.APPROVED];
      const candidate = entry.sourceChangeSetId
        ? await this.prisma.changeSet.findUnique({ where: { id: entry.sourceChangeSetId }, include: csInclude })
        : await this.prisma.changeSet.findFirst({
            where: { targetType: 'CONTENT_ENTRY', targetId: id, status: { in: openStatuses } },
            orderBy: { createdAt: 'desc' },
            include: csInclude,
          });
      if (candidate && openStatuses.includes(candidate.status) && (!candidate.targetId || candidate.targetId === id)) {
        evaluatedCs = candidate;
      }
    }

    let caption = String(dto.caption ?? entry.caption ?? '').trim();
    let title = String(dto.title ?? entry.title ?? '').trim();
    let channel = (dto.channel ?? entry.channel ?? null) as string | null;
    let evaluatedScope: 'PROPOSED_CHANGE_SET' | 'CURRENT_ENTRY' = 'CURRENT_ENTRY';
    let scopeNote = 'Đang chấm bản hiện tại của thẻ (trước apply).';
    if (evaluatedCs) {
      const proposed: any = evaluatedCs.proposedData || {};
      const itemAfter = (key: string) => evaluatedCs.items.find((i: any) => i.itemKey === key)?.after;
      const proposedTitle = itemAfter('title') ?? proposed.title;
      const proposedCaption = itemAfter('caption') ?? proposed.caption;
      const proposedChannel = itemAfter('channel') ?? proposed.channel;
      if (String(proposedCaption ?? '').trim()) {
        title = String(proposedTitle ?? title).trim();
        caption = String(proposedCaption ?? '').trim();
        channel = (proposedChannel ?? channel ?? null) as string | null;
        evaluatedScope = 'PROPOSED_CHANGE_SET';
        scopeNote = `Đang chấm nội dung đề xuất trong change set ${evaluatedCs.id} (${evaluatedCs.status}, chưa apply).`;
      } else {
        scopeNote = 'Change set chưa có caption đề xuất; đang chấm bản hiện tại của thẻ (trước apply).';
      }
    }

    const crit = await this.evaluateCritique({
      title,
      caption,
      brief: entry.brief || undefined,
      channel,
      evaluatedScope,
      evaluatedChangeSetId: evaluatedScope === 'PROPOSED_CHANGE_SET' ? evaluatedCs?.id ?? null : null,
      scopeNote,
    });
    const verification = {
      status: crit.status,
      checks: Object.fromEntries(crit.criteria.map((c) => [c.key, c.passed])),
      findings: crit.findings,
      criticNote: 'Agent phản biện (rule engine 6 tiêu chí, chỉ dùng ProjectMemory đã duyệt).',
      source: 'critic',
      evaluationScope: crit.evaluatedScope,
      evaluatedChangeSetId: crit.evaluatedChangeSetId ?? null,
      scopeNote: crit.scopeNote,
      critique: crit,
    };
    const updated = await this.prisma.contentEntry.update({
      where: { id },
      data: {
        critique: crit as unknown as Prisma.InputJsonValue,
        verification: verification as unknown as Prisma.InputJsonValue,
        ...(dto.caption !== undefined ? { caption } : {}),
      },
    });
    // Không ghi đè Harness verification của change set bằng kết quả phản biện thẻ.
    // Hai loại kiểm chứng được lưu riêng: changeSet.verification* chỉ do Harness ghi.
    await this.trace.trace({
      kind: 'content.critique',
      message: `Phản biện ${crit.status} (${crit.score}/100) · ${crit.evaluatedScope === 'PROPOSED_CHANGE_SET' ? 'nội dung đề xuất' : 'bản hiện tại'}`,
      data: {
        entryId: id,
        status: crit.status,
        criteria: crit.criteria,
        ignoredMemoryIds: crit.ignoredMemoryIds,
        approvedMemoryIds: crit.approvedMemoryIds,
        evaluatedScope: crit.evaluatedScope,
        evaluatedChangeSetId: crit.evaluatedChangeSetId ?? null,
      },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_entry.critiqued',
      targetType: 'content_entry',
      targetId: id,
      metadata: {
        status: crit.status,
        score: crit.score,
        missingKnowledge: Boolean(crit.missingApprovedClbKnowledge),
        evaluatedScope: crit.evaluatedScope,
        evaluatedChangeSetId: crit.evaluatedChangeSetId ?? null,
      },
    });
    const [withOwner] = await this.attachOwners([updated]);
    return { entry: withOwner, critique: crit };
  }

  async evaluateCritique(params: {
    title: string;
    caption: string;
    brief?: string;
    channel?: string | null;
    evaluatedScope?: 'PROPOSED_CHANGE_SET' | 'CURRENT_ENTRY';
    evaluatedChangeSetId?: string | null;
    scopeNote?: string;
  }): Promise<ContentCritique> {
    const { title, caption, brief, channel } = params;
    const { approved, ignored, hasClb } = await this.memorySets();
    const approvedMemories = approved.map((m: any) => ({ type: String(m.type), title: m.title, content: m.content, source: m.source }));
    const outcome = this.verification.verifyCaption({ title, caption, brief, approvedMemories });
    const findings = outcome.findings.map((f) => ({ rule: f.rule, severity: f.severity, message: f.message }));
    const blockedRules = new Set(findings.filter((f) => f.severity === 'BLOCK').map((f) => f.rule));
    const chKey = String(channel || '').trim().toLowerCase();
    const limit = CHANNEL_LIMITS[chKey] || 3000;
    const brandVoiceMem = approved.find((m: any) => String(m.type) === 'BRAND_VOICE');
    const forbiddenTerms = approved
      .filter((m: any) => String(m.type) === 'FORBIDDEN')
      .flatMap((m: any) => [...String(m.content).matchAll(/term:\s*([^;\n]+)/gi)].map((x) => x[1].trim()))
      .filter(Boolean);
    const hitsForbidden = forbiddenTerms.some((t) => caption.toLowerCase().includes(String(t).toLowerCase()));
    const noFabricationFailed = findings.some((f) => ['fabricated_price', 'absolute_guarantee', 'unsourced_number'].includes(f.rule));
    const criteria: ContentCritique['criteria'] = [
      {
        key: 'knowledge',
        label: 'Đúng knowledge CLB đã duyệt',
        passed: hasClb && !blockedRules.has('forbidden_memory_term') && !hitsForbidden,
        severity: 'BLOCK',
        note: hasClb
          ? `Dùng ${approved.length} mục ProjectMemory đã duyệt${hitsForbidden ? '; vi phạm điều cấm đã duyệt' : ''}.`
          : 'Chưa có ProjectMemory CLB thật đã duyệt (bản mẫu/hết hiệu lực bị loại).',
      },
      {
        key: 'no_fabrication',
        label: 'Không bịa giá/số liệu',
        passed: !noFabricationFailed,
        severity: findings.some((f) => ['fabricated_price', 'absolute_guarantee'].includes(f.rule)) ? 'BLOCK' : 'WARNING',
        note: noFabricationFailed ? 'Có giá/cam kết/số liệu chưa nguồn hoặc không khớp bộ nhớ.' : 'Không phát hiện giá/số liệu bịa.',
      },
      {
        key: 'brand_voice',
        label: 'Giọng thương hiệu',
        passed: Boolean(brandVoiceMem) && Boolean(caption.trim()) && !CLICHE_PATTERN.test(caption),
        severity: 'WARNING',
        note: brandVoiceMem
          ? `Đối chiếu BRAND_VOICE: ${brandVoiceMem.title}.`
          : 'Chưa có dữ kiện đối chiếu BRAND_VOICE đã duyệt (cảnh báo, không chặn).',
      },
      {
        key: 'channel_policy',
        label: 'Chính sách kênh',
        passed: Boolean(caption.trim()) && caption.length <= limit && !blockedRules.has('secret_leak') && !blockedRules.has('prompt_injection_output'),
        severity: 'BLOCK',
        note: `Kênh ${chKey || 'chưa chọn'}: ${caption.length}/${limit} ký tự.`,
      },
      {
        key: 'cta',
        label: 'CTA',
        passed: CTA_PATTERN.test(caption),
        severity: 'WARNING',
        note: CTA_PATTERN.test(caption) ? 'Có lời kêu gọi hành động.' : 'Chưa thấy CTA rõ ràng.',
      },
      {
        key: 'length',
        label: 'Độ dài',
        passed: caption.trim().length >= 20 && caption.length <= 4000,
        severity: 'WARNING',
        note: `${caption.trim().length} ký tự (mong đợi 20–4000).`,
      },
    ];
    const failed = criteria.filter((c) => !c.passed);
    const status: ContentCritique['status'] = failed.some((c) => c.severity === 'BLOCK')
      ? 'BLOCK'
      : failed.length > 0
        ? 'WARNING'
        : 'PASS';
    const passedCount = criteria.filter((c) => c.passed).length;
    return {
      status,
      score: Math.round((passedCount / criteria.length) * 100),
      criteria,
      findings,
      approvedMemoryIds: approved.map((m: any) => m.id),
      ignoredMemoryIds: ignored.map((m: any) => m.id),
      missingApprovedClbKnowledge: !hasClb,
      evaluatedScope: params.evaluatedScope ?? 'CURRENT_ENTRY',
      evaluatedChangeSetId: params.evaluatedChangeSetId ?? null,
      scopeNote: params.scopeNote,
      createdAt: new Date().toISOString(),
    };
  }

  // ===== Lịch tuần/tháng theo Asia/Bangkok =====

  async calendar(actor: AuthenticatedMember, query: Record<string, any> = {}) {
    const view = String(query.view || 'week').toLowerCase() === 'month' ? 'month' : 'week';
    const today = bkkDateString();
    const date = parseDateOnly(query.date, today);
    let startDate: string;
    let endDate: string;
    if (view === 'month') {
      startDate = `${date.slice(0, 7)}-01`;
      const first = bkkDayStart(startDate);
      const nextMonth = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1));
      // Tính ngày đầu tháng sau theo múi giờ Bangkok.
      const parts = startDate.split('-').map(Number);
      const nextFirst = new Date(Date.UTC(parts[0], parts[1], 1));
      endDate = addDays(nextFirst.toISOString().slice(0, 10), 0);
      void nextMonth;
    } else {
      const start = bkkDayStart(date);
      const dow = start.getUTCDay() === 0 ? 7 : start.getUTCDay(); // 1=Mon..7=Sun (BKK date same weekday UTC for date-only?)
      const day = new Date(`${date}T00:00:00.000Z`).getUTCDay();
      const mondayOffset = (day === 0 ? -6 : 1 - day);
      startDate = addDays(date, mondayOffset);
      endDate = addDays(startDate, 7);
      void dow;
    }
    const from = bkkDayStart(startDate);
    const to = bkkDayStart(endDate);
    const where: any = { deletedAt: null, scheduledAt: { gte: from, lt: to } };
    const demo = String(query.isDemo ?? query.includeDemo ?? '').toLowerCase();
    if (this.isDirector(actor) && (demo === 'true' || demo === '1' || demo === 'all')) {
      if (demo !== 'all') where.isDemo = true;
    } else {
      where.isDemo = false;
    }
    if (query.channel) where.channel = String(query.channel);
    if (query.status) where.status = String(query.status).toUpperCase();
    if (query.pillar) where.pillar = String(query.pillar);
    if (query.agentId) where.ownerAgentId = String(query.agentId);
    const rows = await this.prisma.contentEntry.findMany({ where, orderBy: { scheduledAt: 'asc' } });
    const entries = await this.attachOwners(rows);
    await this.safeAlerts();
    const days: Array<{ date: string; entries: any[] }> = [];
    const totalDays = view === 'month'
      ? Math.round((bkkDayStart(endDate).getTime() - bkkDayStart(startDate).getTime()) / 86400000)
      : 7;
    for (let i = 0; i < totalDays; i += 1) {
      const d = addDays(startDate, i);
      days.push({ date: d, entries: entries.filter((e: any) => e.scheduledAt && bkkDateString(new Date(e.scheduledAt)) === d) });
    }
    // Bài trễ: lịch trước hiện tại nhưng chưa đăng/đo, thuộc phạm vi lọc demo/không demo.
    const overdueWhere: any = {
      deletedAt: null,
      scheduledAt: { lt: new Date() },
      status: { notIn: ['PUBLISHED', 'MEASURED'] },
      isDemo: where.isDemo === true ? true : where.isDemo === false ? false : undefined,
    };
    if (query.agentId) overdueWhere.ownerAgentId = String(query.agentId);
    const overdueRows = await this.prisma.contentEntry.findMany({ where: overdueWhere, orderBy: { scheduledAt: 'asc' }, take: 100 });
    const overdue = await this.attachOwners(overdueRows);
    return {
      view,
      timezone: 'Asia/Bangkok',
      date,
      startDate,
      endDate,
      days,
      entries,
      overdue,
      counts: {
        total: entries.length,
        overdue: overdue.length,
        byStatus: CONTENT_STAGES.reduce((acc, st) => {
          acc[st] = entries.filter((e: any) => e.status === st).length;
          return acc;
        }, {} as Record<string, number>),
      },
    };
  }

  // ===== AI đề xuất kế hoạch nội dung =====

  async suggestPlan(actor: AuthenticatedMember, dto: Record<string, any> = {}) {
    if (![AgentRole.DIRECTOR, AgentRole.CONTENT, AgentRole.MARKETING].includes(actor.role)) {
      throw new ForbiddenException('PLAN_FORBIDDEN');
    }
    const { approved, ignored, hasClb } = await this.memorySets();
    if (!hasClb) {
      await this.trace.trace({
        kind: 'content.plan_blocked_missing_knowledge',
        message: 'Chưa có ProjectMemory CLB đã duyệt',
        data: { approvedMemoryIds: approved.map((m: any) => m.id), ignoredMemoryIds: ignored.map((m: any) => m.id) },
      });
      throw new ConflictException({
        code: 'MISSING_APPROVED_CLB_KNOWLEDGE',
        message: 'Chưa có ProjectMemory CLB thật đã được Giám đốc duyệt. Hãy dán và duyệt knowledge CLB trong Admin Harness → Bộ nhớ trước khi đề xuất kế hoạch.',
        ignoredMemoryCount: ignored.length,
      });
    }
    const count = Math.min(Math.max(Number(dto.count) || 4, 1), 8);
    const pillar = dto.pillar ? String(dto.pillar).trim() : '';
    const channel = dto.channel ? String(dto.channel).trim() : 'facebook';
    const weekStart = parseDateOnly(dto.weekStart, bkkDateString());
    const memoriesText = approved
      .map((m: any, i: number) => `[${i + 1}] (${m.type}) ${m.title}: ${String(m.content).slice(0, 1400)}`)
      .join('\n');
    const systemPrompt = [
      'Bạn là agent lập kế hoạch nội dung cho CLB AI Agent / TSS TEAM.',
      'CHỈ dùng các mục ProjectMemory đã duyệt bên dưới. Không bịa giá, số liệu, tên người, lịch học hoặc cam kết.',
      'Nếu thiếu dữ liệu, ghi rõ cần bổ sung knowledge thay vì đoán.',
      'Mỗi ý phải có lý do (reason) và nguồn (source) trích từ tiêu đề memory đã duyệt.',
      'Trả lời JSON hợp lệ dạng {"ideas":[{"title":"...","caption":"...","channel":"...","pillar":"...","reason":"...","source":"..."}]}',
      `Số ý: ${count}. Kênh gợi ý: ${channel}. Trụ cột: ${pillar || 'tự chọn theo memory'}.`,
      '--- PROJECT MEMORY ĐÃ DUYỆT ---',
      memoriesText,
    ].join('\n');
    const userPrompt = `Hãy đề xuất ${count} ý tưởng nội dung cho tuần bắt đầu ${weekStart} theo trụ cột ${pillar || 'phù hợp memory'}. Chỉ trả JSON.`;
    const route = await this.prisma.modelRoute.findFirst({ where: { key: 'HEAVY', enabled: true } });
    const modelVar = route?.primaryModelVar || process.env.FREELLM_MODEL_VAR_PLAN || 'FREELLM_MODEL_HEAVY';
    let result;
    try {
      result = await this.modelClient.call({
        modelVar,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        maxTokens: Math.min(route?.maxTokens || 1800, 2400),
        temperature: 0.5,
      });
    } catch (err) {
      if (err instanceof ModelUnavailableError) {
        await this.trace.trace({
          kind: 'content.plan_blocked_model',
          message: err.message,
          data: { code: err.code, modelVar },
        });
        throw new ServiceUnavailableException({ code: err.code, message: `Không gọi được model: ${err.message}` });
      }
      throw err;
    }
    let parsed: any;
    try {
      parsed = parseJsonLoose(result.content);
    } catch {
      throw new BadGatewayException({ code: 'PLAN_OUTPUT_INVALID', message: 'Model không trả về JSON hợp lệ cho kế hoạch nội dung.' });
    }
    const rawIdeas: any[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.ideas) ? parsed.ideas : [];
    if (rawIdeas.length === 0) {
      throw new BadGatewayException({ code: 'PLAN_EMPTY', message: 'Model không trả về ý tưởng nào.' });
    }
    const totalTokens = result.tokensIn + result.tokensOut;
    const budget = await this.budget.recordUsage({
      runId: null,
      agentId: actor.agentId,
      model: result.model,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      estimatedTokens: result.estimatedTokens,
    });
    const perIdeaIn = Math.ceil(result.tokensIn / rawIdeas.length);
    const perIdeaOut = Math.ceil(result.tokensOut / rawIdeas.length);
    const perIdeaCost = Number((budget.costUsd / rawIdeas.length).toFixed(6));
    const agentRow = await this.actorAgent(actor);
    const agentId = agentRow?.id || actor.agentId;
    const defaultSource = approved.slice(0, 3).map((m: any) => m.title).join('; ');
    const created: any[] = [];
    for (let idx = 0; idx < rawIdeas.length; idx += 1) {
      const idea = rawIdeas[idx] || {};
      const title = String(idea.title || '').trim().slice(0, 200);
      const caption = String(idea.caption || '').trim().slice(0, 4000);
      if (!title) continue;
      const ch = String(idea.channel || channel || '').trim() || null;
      const pil = String(idea.pillar || pillar || '').trim() || null;
      const critique = await this.evaluateCritique({ title, caption, brief: String(idea.reason || ''), channel: ch });
      let source = String(idea.source || '').trim();
      if (!source) {
        const matched = approved.find((m: any) => m.title && JSON.stringify(idea).includes(m.title));
        source = matched ? matched.title : defaultSource;
      }
      const reason = String(idea.reason || '').trim() || `Đề xuất theo trụ cột ${pil || 'chung'} dựa trên ProjectMemory đã duyệt.`;
      const risk = critique.status === 'BLOCK' ? RiskLevel.HIGH : RiskLevel.MEDIUM;
      const items = [
        { itemKey: 'title', label: 'Tiêu đề', before: null, after: title },
        { itemKey: 'caption', label: 'Caption đề xuất', before: null, after: caption },
        { itemKey: 'channel', label: 'Kênh', before: null, after: ch },
        { itemKey: 'pillar', label: 'Trụ cột nội dung', before: null, after: pil },
        { itemKey: 'reason', label: 'Lý do', before: null, after: reason },
        { itemKey: 'source', label: 'Nguồn (ProjectMemory)', before: null, after: source },
      ];
      const cs = await this.prisma.changeSet.create({
        data: {
          kind: 'POST',
          title: `Kế hoạch: ${title}`,
          summary: `Đề xuất kế hoạch nội dung từ ProjectMemory đã duyệt (${approved.length} mục). Chưa vào lịch chính thức cho tới khi duyệt.`,
          agentId,
          requesterId: actor.agentId,
          requesterRole: String(actor.role),
          skillKey: 'content.plan',
          targetType: 'CONTENT_PLAN',
          targetId: null,
          riskLevel: risk,
          status: ChangeSetStatus.PENDING_APPROVAL,
          verificationStatus: critique.status as VerificationStatus,
          verification: { status: critique.status, criteria: critique.criteria, findings: critique.findings, critique } as unknown as Prisma.InputJsonValue,
          tokensIn: perIdeaIn,
          tokensOut: perIdeaOut,
          costUsd: perIdeaCost,
          proposedData: {
            title,
            caption,
            channel: ch,
            pillar: pil,
            reason,
            source,
            plannedDate: null,
            weekStart,
            approvedMemoryIds: approved.map((m: any) => m.id),
            ignoredMemoryIds: ignored.map((m: any) => m.id),
          } as unknown as Prisma.InputJsonValue,
          beforeData: undefined,
          isDemo: Boolean(dto.isDemo) && this.isDirector(actor),
          items: { create: items as any },
        },
        include: { items: { orderBy: { itemKey: 'asc' } } },
      });
      await this.trace.trace({
        changeSetId: cs.id,
        kind: 'content.plan_idea',
        message: `Đề xuất ý tưởng: ${title}`,
        data: { pillar: pil, channel: ch, source, approvedMemoryIds: approved.map((m: any) => m.id), ignoredMemoryIds: ignored.map((m: any) => m.id) },
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'content.plan_suggested',
        targetType: 'change_set',
        targetId: cs.id,
        metadata: { title, pillar: pil, channel: ch, verificationStatus: critique.status, ignoredMemoryCount: ignored.length },
      });
      this.notifications.notify({
        category: 'approval',
        kind: 'warn',
        key: `approval:${cs.id}`,
        text: `Có đề xuất kế hoạch nội dung chờ duyệt: ${title}`,
      });
      created.push(cs);
    }
    return {
      status: 'PENDING_APPROVAL',
      changeSets: created,
      ideas: created.map((cs) => ({
        changeSetId: cs.id,
        title: cs.title,
        status: cs.status,
        riskLevel: cs.riskLevel,
        verificationStatus: cs.verificationStatus,
        proposedData: cs.proposedData,
      })),
      usedApprovedMemoryIds: approved.map((m: any) => m.id),
      ignoredMemoryIds: ignored.map((m: any) => m.id),
      cost: {
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
        totalTokens,
        costUsd: budget.costUsd,
        estimated: budget.estimated || result.estimatedTokens,
      },
      note: 'Đã tạo change set chờ duyệt; chưa đưa vào lịch chính thức.',
    };
  }

  // ===== Duyệt hàng loạt có xem trước từng bài =====

  async bulkApprove(actor: AuthenticatedMember, dto: Record<string, any> = {}) {
    if (!this.canPublish(actor) && actor.role !== AgentRole.CONTENT) throw new ForbiddenException('APPROVAL_FORBIDDEN');
    if (!this.canPublish(actor)) throw new ForbiddenException('APPROVAL_FORBIDDEN');
    if (dto.previewed !== true) throw new BadRequestException('PREVIEW_REQUIRED: phải xem trước từng bài trước khi duyệt hàng loạt.');
    const items: any[] = Array.isArray(dto.items) ? dto.items : [];
    if (items.length === 0) throw new BadRequestException('EXPLICIT_PREVIEW_SELECTION_REQUIRED: cần chọn từng bài và từng mục.');
    const seen = new Set<string>();
    const results: any[] = [];
    for (const reqItem of items) {
      const csId = String(reqItem?.changeSetId || '').trim();
      const itemKeys = Array.isArray(reqItem?.itemKeys) ? reqItem.itemKeys.map((k: any) => String(k)) : [];
      if (!csId) throw new BadRequestException('CHANGESET_ID_REQUIRED');
      if (seen.has(csId)) throw new BadRequestException(`DUPLICATE_CHANGESET:${csId}`);
      seen.add(csId);
      if (itemKeys.length === 0) throw new BadRequestException(`ITEM_KEYS_REQUIRED:${csId} — không duyệt mù toàn bộ.`);
      // Mỗi bài phải đọc được + đủ quyền duyệt trước khi bấm (server kiểm lại lần nữa trong approve).
      const cs = await this.changeSets.getOne(actor, csId);
      if (!this.changeSets.canApprove(actor, cs)) {
        throw new ForbiddenException(`APPROVAL_FORBIDDEN:${csId}`);
      }
      const validKeys = new Set(cs.items.map((i: any) => i.itemKey));
      for (const k of itemKeys) {
        if (!validKeys.has(k)) throw new BadRequestException(`UNKNOWN_ITEM_KEY:${k}`);
      }
      const allKeys = cs.items.map((i: any) => i.itemKey);
      const mode = itemKeys.length === allKeys.length && allKeys.every((k: string) => itemKeys.includes(k)) ? 'full' : 'partial';
      const approved = await this.changeSets.approve(actor, csId, { mode, itemKeys, reason: dto.reason || 'Duyệt hàng loạt sau xem trước' }, `bulk:${csId}:${itemKeys.sort().join(',')}`);
      results.push({
        changeSetId: csId,
        status: approved.status,
        approvedItemKeys: itemKeys,
        title: approved.title,
        mode,
      });
    }
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content.bulk_approved',
      targetType: 'change_set',
      targetId: null,
      metadata: { count: results.length, items: results.map((r) => ({ changeSetId: r.changeSetId, itemKeys: r.approvedItemKeys, mode: r.mode })) },
    });
    return { approved: results.length, results };
  }

  // ===== Thông báo: bài trễ + budget sắp vượt =====

  async checkAndNotify() {
    const now = new Date();
    const overdue = await this.prisma.contentEntry.findMany({
      where: { deletedAt: null, scheduledAt: { lt: now }, status: { notIn: ['PUBLISHED', 'MEASURED'] }, isDemo: false },
      orderBy: { scheduledAt: 'asc' },
      take: 50,
    });
    for (const e of overdue) {
      this.notifications.notify({
        category: 'overdue',
        kind: 'warn',
        key: `overdue:${e.id}`,
        text: `Bài trễ lịch: ${e.title}`,
      });
    }
    const budgets = await this.budget.getOverview();
    for (const b of budgets as any[]) {
      if (b.status === 'warning' || b.status === 'exceeded') {
        this.notifications.notify({
          category: 'budget',
          kind: 'warn',
          key: `budget:${b.scope}:${b.scopeKey}:${b.status}`,
          text: `Ngân sách ${b.status === 'exceeded' ? 'đã chạm trần' : 'sắp vượt'}: ${b.scope} ${b.scopeKey}`,
        });
      }
    }
    return { overdue: overdue.length, budgets: (budgets as any[]).filter((b) => b.status === 'warning' || b.status === 'exceeded').length };
  }

  // ===== Migrate legacy ContentEntry/content-log idempotent =====

  private resolveContentLogPath(): string {
    if (process.env.CONTENT_LOG_PATH) return process.env.CONTENT_LOG_PATH;
    let dir = path.resolve(process.cwd());
    for (let i = 0; i < 6; i += 1) {
      const candidate = path.join(dir, 'apps', 'content-bot', 'content-log.md');
      if (fs.existsSync(candidate)) return candidate;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return path.join(path.resolve(process.cwd()), 'apps', 'content-bot', 'content-log.md');
  }

  async migrateLegacy(actor?: AuthenticatedMember) {
    let importedEntries = 0;
    let backfilledEntries = 0;
    const legacyEntries = await this.prisma.contentEntry.findMany({ where: { stableKey: null } });
    for (const e of legacyEntries) {
      const key = `legacy:entry:${e.id}`;
      const exists = await this.prisma.contentEntry.findUnique({ where: { stableKey: key } });
      if (exists) continue;
      await this.prisma.contentEntry.update({
        where: { id: e.id },
        data: {
          stableKey: key,
          // Bản ghi cũ toàn dữ liệu mẫu shop cá: đánh dấu demo để không lẫn lịch chính thức.
          isDemo: true,
          dataSource: e.dataSource || 'legacy_entry',
        },
      });
      backfilledEntries += 1;
    }

    let importedLog = 0;
    let skippedLog = 0;
    const logPath = this.resolveContentLogPath();
    if (fs.existsSync(logPath)) {
      const raw = fs.readFileSync(logPath, 'utf-8');
      const blocks = raw
        .split(/\n-{3,}\s*\n/)
        .map((b) => b.trim())
        .filter((b) => b.startsWith('## ') && /Brief|Nội dung|Noi dung/i.test(b));
      const director = await this.prisma.agent.findUnique({ where: { role: AgentRole.DIRECTOR } });
      for (const block of blocks) {
        const stableKey = `legacy-log:${crypto.createHash('sha256').update(block).digest('hex').slice(0, 32)}`;
        const exists = await this.prisma.contentEntry.findUnique({ where: { stableKey } });
        if (exists) {
          skippedLog += 1;
          continue;
        }
        const headMatch = block.match(/^##\s+(.+)$/m);
        const head = headMatch ? headMatch[1].trim() : 'Legacy content-log';
        const briefMatch = block.match(/\*\*(?:Brief|Yêu cầu)\s*:?\*\*\s*([\s\S]*?)(?=\n\*\*|$)/i);
        const contentMatch = block.match(/\*\*(?:Nội dung|Noi dung|Content)\s*:?\*\*\s*([\s\S]*?)(?=\n\*\*|$)/i);
        const brief = (briefMatch?.[1] || head).trim().slice(0, 2000);
        const caption = (contentMatch?.[1] || '').trim().slice(0, 4000);
        const title = `[Legacy content-log] ${head}`.slice(0, 200);
        try {
          await this.prisma.contentEntry.create({
            data: {
              title,
              brief,
              caption,
              status: 'APPROVED',
              approvalStatus: 'LEGACY_IMPORT',
              dataSource: 'legacy_content_log',
              isDemo: true,
              ownerAgentId: director?.id || null,
              stableKey,
            },
          });
          importedLog += 1;
        } catch (err: any) {
          if (err?.code === 'P2002') skippedLog += 1;
          else throw err;
        }
      }
    }
    await this.trace.trace({
      kind: 'content.legacy_migrated',
      message: 'Migrate legacy ContentEntry/content-log (idempotent)',
      data: { backfilledEntries, importedLog, skippedLog, importedEntries },
    });
    if (actor) {
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'content.legacy_migrated',
        targetType: 'content_entry',
        targetId: null,
        metadata: { backfilledEntries, importedLog, skippedLog },
      });
    }
    return { backfilledEntries, importedEntries, importedLog, skippedLog, totalImported: backfilledEntries + importedLog };
  }

  async filters() {
    const rows = await this.prisma.contentEntry.findMany({
      where: { deletedAt: null, isDemo: false },
      select: { channel: true, pillar: true, ownerAgentId: true },
    });
    const agents = await this.prisma.agent.findMany({ select: { id: true, role: true, realUserName: true }, orderBy: { deskIndex: 'asc' } });
    return {
      stages: CONTENT_STAGES,
      channels: Array.from(new Set(rows.map((r) => r.channel).filter(Boolean))),
      pillars: Array.from(new Set(rows.map((r) => r.pillar).filter(Boolean))),
      agents: agents.filter((a) => rows.some((r) => r.ownerAgentId === a.id) || a.role === 'CONTENT' || a.role === 'MARKETING'),
    };
  }
}
