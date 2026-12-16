import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { ChangeSetStatus, Prisma, RiskLevel, RunStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TraceService } from './trace.service';
import { IdempotencyService } from '../common/idempotency.service';
import { NotificationService } from '../common/notification.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { AuthenticatedMember } from '../auth/member-auth.guard';

export interface ProposeChangeSetInput {
  kind: 'CAPTION' | 'POST';
  title: string;
  summary: string;
  agentId: string;
  requesterId?: string | null;
  requesterRole?: string | null;
  skillKey?: string | null;
  runId?: string | null;
  targetId?: string | null;
  riskLevel: RiskLevel;
  verificationStatus: VerificationStatus;
  verification?: unknown;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  proposed: { title: string; caption: string; channel?: string | null };
  before?: { title: string; caption: string; channel?: string | null } | null;
}

@Injectable()
export class ChangeSetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly trace: TraceService,
    private readonly idempotency: IdempotencyService,
    private readonly gateway: OfficeGateway,
    private readonly notifications: NotificationService,
  ) {}

  private contentApproverEnabled(): boolean {
    return (process.env.HARNESS_CONTENT_APPROVER_ENABLED || '').toLowerCase() === 'true';
  }

  canApprove(actor: AuthenticatedMember, cs: { kind: string; riskLevel: string; targetType: string; verificationStatus?: string | null }): boolean {
    if (actor.role === AgentRole.DIRECTOR) return true;
    if (
      actor.role === AgentRole.CONTENT &&
      this.contentApproverEnabled() &&
      (cs.kind === 'CAPTION' || cs.kind === 'POST') &&
      cs.targetType === 'CONTENT_ENTRY' &&
      (cs.riskLevel === 'LOW' || cs.riskLevel === 'MEDIUM') &&
      cs.verificationStatus !== 'BLOCK'
    ) {
      return true;
    }
    return false;
  }

  private async loadAccessible(actor: AuthenticatedMember, id: string) {
    const cs = await this.prisma.changeSet.findUnique({
      where: { id },
      include: {
        items: { orderBy: { itemKey: 'asc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
        snapshots: true,
        agent: { select: { id: true, role: true, realUserName: true } },
      },
    });
    if (!cs) throw new NotFoundException('Không tìm thấy change set');
    const isDirector = actor.role === AgentRole.DIRECTOR;
    if (!isDirector && cs.requesterId !== actor.agentId) {
      throw new ForbiddenException('CHANGESET_FORBIDDEN');
    }
    return cs;
  }

  private async loadForApproval(actor: AuthenticatedMember, id: string) {
    const cs = await this.loadAccessible(actor, id);
    if (!this.canApprove(actor, cs)) {
      throw new ForbiddenException('APPROVAL_FORBIDDEN');
    }
    return cs;
  }

  async proposeFromRun(input: ProposeChangeSetInput) {
    const baseBefore = input.before ?? null;
    const items = [
      {
        itemKey: 'title',
        label: 'Tiêu đề',
        before: baseBefore ? baseBefore.title : null,
        after: input.proposed.title,
      },
      {
        itemKey: 'caption',
        label: 'Nội dung caption',
        before: baseBefore ? baseBefore.caption : null,
        after: input.proposed.caption,
      },
      ...(input.proposed.channel !== undefined
        ? [{
            itemKey: 'channel',
            label: 'Kênh đăng',
            before: baseBefore ? (baseBefore.channel ?? null) : null,
            after: input.proposed.channel ?? null,
          }]
        : []),
    ];

    const created = await this.prisma.changeSet.create({
      data: {
        kind: input.kind,
        title: input.title,
        summary: input.summary,
        agentId: input.agentId,
        requesterId: input.requesterId ?? null,
        requesterRole: input.requesterRole ?? null,
        skillKey: input.skillKey ?? null,
        runId: input.runId ?? null,
        targetType: 'CONTENT_ENTRY',
        targetId: input.targetId ?? null,
        riskLevel: input.riskLevel,
        status: ChangeSetStatus.PENDING_APPROVAL,
        verificationStatus: input.verificationStatus,
        verification: (input.verification ?? undefined) as Prisma.InputJsonValue | undefined,
        tokensIn: input.tokensIn,
        tokensOut: input.tokensOut,
        costUsd: input.costUsd,
        proposedData: input.proposed as unknown as Prisma.InputJsonValue,
        beforeData: (baseBefore ?? undefined) as Prisma.InputJsonValue | undefined,
        items: { create: items as any },
      },
      include: { items: { orderBy: { itemKey: 'asc' } } },
    });

    // Liên kết thẻ nội dung với change set mới ngay khi đề xuất (không đợi tới lúc apply),
    // để mở thẻ thấy ngay change set đang chờ duyệt thay vì change set cũ/Chưa có change set.
    if (input.targetId && input.kind === 'CAPTION') {
      await this.prisma.contentEntry.updateMany({
        where: { id: input.targetId, deletedAt: null },
        data: { sourceChangeSetId: created.id },
      });
    }

    await this.trace.trace({
      runId: input.runId ?? null,
      changeSetId: created.id,
      kind: 'changeset.created',
      message: `Tạo change set ${created.id}`,
      data: { kind: created.kind, riskLevel: created.riskLevel, verificationStatus: created.verificationStatus, items: items.map((i) => i.itemKey) },
    });
    await this.audit.log({
      actorId: input.requesterId ?? null,
      actorRole: input.requesterRole ?? null,
      action: 'changeset.created',
      targetType: 'change_set',
      targetId: created.id,
      metadata: { agentId: input.agentId, kind: created.kind, riskLevel: created.riskLevel },
    });
    this.gateway.broadcastHarnessChangeSet?.({
      changeSetId: created.id,
      agentId: created.agentId,
      status: created.status,
      riskLevel: created.riskLevel,
      kind: created.kind,
    });

    // Chính sách rõ ràng: chỉ tự áp dụng rủi ro thấp khi Admin bật biến môi trường và verification PASS.
    const autoApply = (process.env.HARNESS_AUTO_APPLY_LOW || '').toLowerCase() === 'true';
    if (autoApply && created.riskLevel === RiskLevel.LOW && created.verificationStatus === VerificationStatus.PASS) {
      const systemActor: AuthenticatedMember = { agentId: input.agentId, role: AgentRole.DIRECTOR };
      return this.apply(systemActor, created.id, `auto-${created.id}`);
    }
    this.notifications.notify({
      category: 'approval',
      kind: 'warn',
      key: `approval:${created.id}`,
      text: `Có change set chờ duyệt: ${created.title}`,
    });
    return this.loadAccessibleById(created.id);
  }

  private async loadAccessibleById(id: string) {
    return this.prisma.changeSet.findUnique({
      where: { id },
      include: {
        items: { orderBy: { itemKey: 'asc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
        snapshots: true,
        agent: { select: { id: true, role: true, realUserName: true } },
      },
    });
  }

  async listAccessible(
    actor: AuthenticatedMember,
    filters: number | { limit?: number; status?: string; riskLevel?: string; agentId?: string } = {},
  ) {
    const opts = typeof filters === 'number' ? { limit: filters } : (filters || {});
    const where: any = actor.role === AgentRole.DIRECTOR ? {} : { requesterId: actor.agentId };
    if (opts.status) where.status = String(opts.status).toUpperCase();
    if (opts.riskLevel) where.riskLevel = String(opts.riskLevel).toUpperCase();
    if (opts.agentId) where.agentId = String(opts.agentId);
    const rows = await this.prisma.changeSet.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(opts.limit) || 50, 1), 100),
      include: {
        items: { orderBy: { itemKey: 'asc' } },
        approvals: { orderBy: { createdAt: 'desc' } },
        snapshots: true,
        agent: { select: { id: true, role: true, realUserName: true } },
      },
    });
    return rows;
  }

  async getOne(actor: AuthenticatedMember, id: string) {
    return this.loadAccessible(actor, id);
  }

  async approve(
    actor: AuthenticatedMember,
    id: string,
    body: { mode?: 'full' | 'partial'; itemKeys?: string[]; reason?: string },
    idempotencyKey?: string,
  ) {
    const idem = await this.idempotency.execute(`changeset.approve:${id}`, idempotencyKey, actor.agentId, async () => {
      const cs = await this.loadForApproval(actor, id);
      if (cs.verificationStatus === VerificationStatus.BLOCK) {
        throw new BadRequestException(this.verificationBlockedMessage(cs, 'không thể duyệt change set bị chặn'));
      }
      // Bấm hai lần (không cần key): trả nguyên trạng, không tạo Approval trùng.
      if (cs.status === ChangeSetStatus.APPROVED || cs.status === ChangeSetStatus.PARTIALLY_APPROVED) {
        return cs;
      }
      if (cs.status !== ChangeSetStatus.PENDING_APPROVAL) {
        throw new BadRequestException(`CHANGESET_NOT_PENDING: trạng thái hiện tại ${cs.status}`);
      }

      const partial = body?.mode === 'partial' || (Array.isArray(body?.itemKeys) && body.itemKeys.length > 0);
      let selectedKeys: string[];
      if (partial) {
        selectedKeys = Array.from(new Set((body.itemKeys || []).map((k) => String(k))));
        if (selectedKeys.length === 0) throw new BadRequestException('PARTIAL_KEYS_REQUIRED');
        const validKeys = new Set(cs.items.map((i) => i.itemKey));
        for (const k of selectedKeys) {
          if (!validKeys.has(k)) throw new BadRequestException(`UNKNOWN_ITEM_KEY:${k}`);
        }
      } else {
        selectedKeys = cs.items.map((i) => i.itemKey);
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        for (const item of cs.items) {
          const approved = selectedKeys.includes(item.itemKey);
          await tx.changeSetItem.update({ where: { id: item.id }, data: { approved } });
        }
        const approval = await tx.approval.create({
          data: {
            changeSetId: id,
            approverId: actor.agentId,
            approverRole: String(actor.role),
            decision: partial ? 'APPROVE_PARTIAL' : 'APPROVE',
            reason: body?.reason?.trim() || null,
            partialItemKeys: partial ? selectedKeys : [],
            idempotencyKey: idempotencyKey || null,
          },
        });
        return tx.changeSet.update({
          where: { id },
          data: { status: partial ? ChangeSetStatus.PARTIALLY_APPROVED : ChangeSetStatus.APPROVED },
          include: {
            items: { orderBy: { itemKey: 'asc' } },
            approvals: { orderBy: { createdAt: 'desc' } },
            snapshots: true,
            agent: { select: { id: true, role: true, realUserName: true } },
          },
        });
      });

      await this.trace.trace({
        runId: updated.runId,
        changeSetId: id,
        kind: 'changeset.approved',
        message: partial ? 'Duyệt một phần change set' : 'Duyệt toàn bộ change set',
        data: { approverRole: String(actor.role), approverId: actor.agentId, selectedKeys, decision: partial ? 'APPROVE_PARTIAL' : 'APPROVE' },
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: partial ? 'changeset.approve_partial' : 'changeset.approve',
        targetType: 'change_set',
        targetId: id,
        metadata: { selectedKeys },
      });
      this.gateway.broadcastHarnessApproval?.({
        changeSetId: id,
        decision: partial ? 'APPROVE_PARTIAL' : 'APPROVE',
        approverRole: String(actor.role),
        status: updated.status,
        agentId: updated.agentId,
      });
      return updated;
    });
    return idem.result;
  }

  async rejectOrRequestChanges(
    actor: AuthenticatedMember,
    id: string,
    decision: 'REJECT' | 'REQUEST_CHANGES',
    reason: string | undefined,
    idempotencyKey?: string,
  ) {
    const idem = await this.idempotency.execute(`changeset.${decision}:${id}`, idempotencyKey, actor.agentId, async () => {
      const cs = await this.loadForApproval(actor, id);
      if (cs.status !== ChangeSetStatus.PENDING_APPROVAL) {
        return cs;
      }
      const cleanReason = (reason || '').trim();
      if (decision === 'REJECT' && !cleanReason) {
        throw new BadRequestException('REASON_REQUIRED');
      }
      const nextStatus = decision === 'REJECT' ? ChangeSetStatus.REJECTED : ChangeSetStatus.CHANGES_REQUESTED;
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.approval.create({
          data: {
            changeSetId: id,
            approverId: actor.agentId,
            approverRole: String(actor.role),
            decision,
            reason: cleanReason || null,
            idempotencyKey: idempotencyKey || null,
          },
        });
        return tx.changeSet.update({
          where: { id },
          data: { status: nextStatus },
          include: { items: { orderBy: { itemKey: 'asc' } }, approvals: { orderBy: { createdAt: 'desc' } } },
        });
      });
      if (updated.runId) {
        const nextRunStatus = decision === 'REJECT' ? RunStatus.FAILED : RunStatus.WAITING_INPUT;
        await this.prisma.run.update({
          where: { id: updated.runId },
          data: {
            status: nextRunStatus,
            errorCode: decision === 'REJECT' ? 'APPROVAL_REJECTED' : 'CHANGES_REQUESTED',
            errorReason: cleanReason || null,
            ...(decision === 'REJECT' ? { finishedAt: new Date() } : {}),
          },
        }).catch(() => undefined);
        this.gateway.broadcastHarnessRun?.({
          runId: updated.runId,
          agentId: updated.agentId,
          status: nextRunStatus,
          changeSetId: id,
          errorCode: decision === 'REJECT' ? 'APPROVAL_REJECTED' : 'CHANGES_REQUESTED',
        });
      }
      this.gateway.broadcastHarnessChangeSet?.({
        changeSetId: id,
        agentId: updated.agentId,
        status: updated.status,
        riskLevel: updated.riskLevel,
        kind: updated.kind,
      });
      await this.trace.trace({
        runId: updated.runId,
        changeSetId: id,
        kind: decision === 'REJECT' ? 'changeset.rejected' : 'changeset.changes_requested',
        message: cleanReason || undefined,
        data: { approverRole: String(actor.role) },
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: decision === 'REJECT' ? 'changeset.reject' : 'changeset.request_changes',
        targetType: 'change_set',
        targetId: id,
        metadata: { reason: cleanReason },
      });
      return updated;
    });
    return idem.result;
  }

  /**
   * Chỉ kiểm Harness verification gắn với change set. Kết quả Agent phản biện của thẻ
   * (critique) lưu riêng trên ContentEntry, không dùng để chặn apply.
   */
  private verificationBlockedMessage(cs: { verificationStatus?: string | null; verification?: unknown }, prefix = 'không thể áp dụng'): string {
    const verification: any = cs.verification || {};
    const findings: any[] = Array.isArray(verification.findings) ? verification.findings : [];
    const reasons = Array.from(
      new Set(
        findings
          .filter((f) => f && f.severity === 'BLOCK')
          .map((f) => String(f.message || f.rule || '').trim())
          .filter(Boolean),
      ),
    );
    const detail = reasons.length > 0 ? ` — lý do: ${reasons.slice(0, 3).join('; ')}` : '';
    return `VERIFICATION_BLOCKED: Harness verification của change set đang BLOCK, ${prefix}${detail}`;
  }

  async apply(actor: AuthenticatedMember, id: string, idempotencyKey?: string) {
    const idem = await this.idempotency.execute(`changeset.apply:${id}`, idempotencyKey, actor.agentId, async () => {
      const cs = await this.loadForApproval(actor, id);
      if (cs.status === ChangeSetStatus.APPLIED) {
        return this.loadAccessibleById(id);
      }
      if (cs.status !== ChangeSetStatus.APPROVED && cs.status !== ChangeSetStatus.PARTIALLY_APPROVED) {
        throw new BadRequestException(`CHANGESET_NOT_APPROVED: trạng thái hiện tại ${cs.status}`);
      }
      if (cs.verificationStatus === VerificationStatus.BLOCK) {
        throw new BadRequestException(this.verificationBlockedMessage(cs));
      }
      const approvedItems = cs.items.filter((i) => i.approved);
      if (approvedItems.length === 0) throw new BadRequestException('NO_APPROVED_ITEMS');

      const isPlan = cs.targetType === 'CONTENT_PLAN';
      let entry: any = null;
      let beforeSnapshot: any = null;
      if (!isPlan && cs.targetId) {
        entry = await this.prisma.contentEntry.findUnique({ where: { id: cs.targetId } });
        if (!entry || entry.deletedAt) throw new NotFoundException('CONTENT_ENTRY_NOT_FOUND');
        // Lưu đủ trạng thái trước (kể cả status) để undo khôi phục đúng bản ghi cũ.
        beforeSnapshot = { title: entry.title, caption: entry.caption, channel: entry.channel ?? null, status: entry.status, approvalStatus: entry.approvalStatus ?? null };
      }

      const proposed = (cs.proposedData as any) || {};
      const approvedValue = (key: string): any => {
        const item = approvedItems.find((i) => i.itemKey === key);
        return item ? (item.after as any) : undefined;
      };
      // Bản ghi mới: chỉ điền phần được duyệt; phần chưa duyệt giữ mặc định rỗng.
      const merged = {
        title: beforeSnapshot ? beforeSnapshot.title : '',
        caption: beforeSnapshot ? beforeSnapshot.caption : '',
        channel: beforeSnapshot ? beforeSnapshot.channel : null,
      };
      for (const item of approvedItems) {
        if (item.itemKey === 'title') merged.title = String((item.after as any) ?? '');
        if (item.itemKey === 'caption') merged.caption = String((item.after as any) ?? '');
        if (item.itemKey === 'channel') merged.channel = (item.after as any) ?? null;
      }

      let targetId = cs.targetId;
      if (isPlan) {
        // Kế hoạch AI đã được duyệt: tạo thẻ ở cột Ý tưởng, KHÔNG tự xếp lịch chính thức.
        const reason = proposed.reason ? `Lý do: ${proposed.reason}` : '';
        const source = proposed.source ? `Nguồn: ${proposed.source}` : '';
        const createdEntry = await this.prisma.contentEntry.create({
          data: {
            title: String(merged.title || proposed.title || 'Đề xuất nội dung'),
            caption: String(merged.caption ?? proposed.caption ?? ''),
            channel: merged.channel ?? proposed.channel ?? null,
            brief: [reason, source, cs.summary].filter(Boolean).join('\n'),
            pillar: approvedValue('pillar') ?? proposed.pillar ?? null,
            scheduledAt: null,
            ownerAgentId: cs.requesterId ?? null,
            status: 'IDEA',
            approvalStatus: 'APPROVED',
            dataSource: 'ai_plan',
            verification: (cs.verification ?? undefined) as Prisma.InputJsonValue | undefined,
            stableKey: `plan:${cs.id}`,
            sourceChangeSetId: cs.id,
            isDemo: cs.isDemo,
          },
        });
        targetId = createdEntry.id;
        entry = createdEntry;
      } else if (entry) {
        await this.prisma.contentEntry.update({
          where: { id: entry.id },
          data: {
            title: merged.title,
            caption: merged.caption,
            channel: merged.channel,
            status: 'APPROVED',
            approvalStatus: 'APPROVED',
            sourceChangeSetId: cs.id,
            ...(cs.verification ? { verification: cs.verification as Prisma.InputJsonValue } : {}),
          },
        });
      } else {
        const createdEntry = await this.prisma.contentEntry.create({
          data: {
            title: merged.title || 'Nội dung chưa đặt tên',
            caption: merged.caption,
            channel: merged.channel,
            brief: cs.summary,
            status: 'APPROVED',
            approvalStatus: 'APPROVED',
            dataSource: 'harness_apply',
            verification: (cs.verification ?? undefined) as Prisma.InputJsonValue | undefined,
            stableKey: `changeset:${cs.id}`,
            sourceChangeSetId: cs.id,
            isDemo: cs.isDemo,
          },
        });
        targetId = createdEntry.id;
        entry = createdEntry;
      }

      const applied = await this.prisma.$transaction(async (tx) => {
        for (const item of approvedItems) {
          await tx.changeSetItem.update({ where: { id: item.id }, data: { applied: true } });
        }
        await tx.changeSnapshot.upsert({
          where: { changeSetId: id },
          create: {
            changeSetId: id,
            targetType: cs.targetType,
            targetId,
            before: beforeSnapshot ?? Prisma.JsonNull,
            after: { title: merged.title, caption: merged.caption, channel: merged.channel } as any,
            applied: true,
          },
          update: {
            targetId,
            before: beforeSnapshot ?? Prisma.JsonNull,
            after: { title: merged.title, caption: merged.caption, channel: merged.channel } as any,
            applied: true,
          },
        });
        return tx.changeSet.update({
          where: { id },
          data: { status: ChangeSetStatus.APPLIED, targetId, appliedAt: new Date() },
          include: { items: { orderBy: { itemKey: 'asc' } }, approvals: { orderBy: { createdAt: 'desc' } }, snapshots: true, agent: { select: { id: true, role: true, realUserName: true } } },
        });
      });

      if (cs.runId) {
        await this.prisma.run.update({
          where: { id: cs.runId },
          data: { status: RunStatus.SUCCEEDED, finishedAt: new Date(), errorCode: null, errorReason: null },
        }).catch(() => undefined);
      }

      await this.trace.trace({
        runId: cs.runId,
        changeSetId: id,
        kind: 'changeset.applied',
        message: 'Áp dụng change set vào nội dung',
        data: { targetId, appliedItemKeys: approvedItems.map((i) => i.itemKey), approverRole: String(actor.role) },
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'changeset.apply',
        targetType: 'change_set',
        targetId: id,
        metadata: { targetId, appliedItemKeys: approvedItems.map((i) => i.itemKey) },
      });
      this.gateway.broadcastHarnessChangeSet?.({
        changeSetId: id,
        agentId: applied.agentId,
        status: applied.status,
        riskLevel: applied.riskLevel,
        kind: applied.kind,
      });
      return applied;
    });
    return idem.result;
  }

  async undo(actor: AuthenticatedMember, id: string, idempotencyKey?: string) {
    const idem = await this.idempotency.execute(`changeset.undo:${id}`, idempotencyKey, actor.agentId, async () => {
      const cs = await this.loadForApproval(actor, id);
      if (cs.status === ChangeSetStatus.UNDONE) return this.loadAccessibleById(id);
      if (cs.status !== ChangeSetStatus.APPLIED) {
        throw new BadRequestException(`CHANGESET_NOT_APPLIED: trạng thái hiện tại ${cs.status}`);
      }
      const snapshot = cs.snapshots[0];
      if (!snapshot) throw new BadRequestException('SNAPSHOT_MISSING');
      const targetId = snapshot.targetId || cs.targetId;
      if (!targetId) throw new BadRequestException('TARGET_MISSING');

      const before: any = snapshot.before;
      if (before && typeof before === 'object') {
        // Bản ghi đã tồn tại trước change set: khôi phục đúng nội dung + trạng thái cũ, không đưa vào thùng rác.
        await this.prisma.contentEntry.update({
          where: { id: targetId },
          data: {
            title: String(before.title ?? ''),
            caption: String(before.caption ?? ''),
            channel: before.channel ?? null,
            deletedAt: null,
            status: String(before.status || 'DRAFT'),
            approvalStatus: before.approvalStatus ?? null,
          },
        });
      } else {
        // Bản ghi được tạo mới bởi change set: xóa mềm vào thùng rác, không xóa cứng.
        const entry = await this.prisma.contentEntry.findUnique({ where: { id: targetId } });
        if (entry) {
          await this.prisma.contentEntry.update({
            where: { id: targetId },
            data: { deletedAt: new Date(), status: 'TRASHED' },
          });
          await this.prisma.trashEntry.create({
            data: {
              entityType: 'CONTENT_ENTRY',
              entityId: entry.id,
              payload: { ...entry, createdAt: entry.createdAt.toISOString(), updatedAt: entry.updatedAt.toISOString(), deletedAt: entry.deletedAt ? entry.deletedAt.toISOString() : null } as any,
              deletedById: actor.agentId,
              restoreUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
            },
          });
        }
      }

      await this.prisma.$transaction(async (tx) => {
        await tx.changeSetItem.updateMany({ where: { changeSetId: id, applied: true }, data: { undone: true } });
        await tx.changeSnapshot.update({ where: { changeSetId: id }, data: { undone: true, undoneAt: new Date() } });
        await tx.changeSet.update({ where: { id }, data: { status: ChangeSetStatus.UNDONE, undoneAt: new Date() } });
      });

      await this.trace.trace({
        runId: cs.runId,
        changeSetId: id,
        kind: 'changeset.undone',
        message: 'Hoàn tác change set',
        data: { targetId, hadBefore: Boolean(before), actorRole: String(actor.role) },
      });
      await this.audit.log({
        actorId: actor.agentId,
        actorRole: String(actor.role),
        action: 'changeset.undo',
        targetType: 'change_set',
        targetId: id,
        metadata: { targetId, hadBefore: Boolean(before) },
      });
      this.gateway.broadcastHarnessChangeSet?.({
        changeSetId: id,
        agentId: cs.agentId,
        status: ChangeSetStatus.UNDONE,
        riskLevel: cs.riskLevel,
        kind: cs.kind,
      });
      if (cs.runId) {
        const runAfter = await this.prisma.run.findUnique({ where: { id: cs.runId } });
        this.gateway.broadcastHarnessRun?.({
          runId: cs.runId,
          agentId: cs.agentId,
          status: runAfter?.status || 'SUCCEEDED',
          changeSetId: id,
        });
      }
      return this.loadAccessibleById(id);
    });
    return idem.result;
  }

  // ===== Nội dung: xóa hai bước (mềm -> thùng rác -> purge) =====

  async listEntries(includeDeleted = false) {
    return this.prisma.contentEntry.findMany({
      where: includeDeleted ? {} : { deletedAt: null },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async softDeleteEntry(actor: AuthenticatedMember, entryId: string) {
    if (actor.role !== AgentRole.DIRECTOR) throw new ForbiddenException('DIRECTOR_ONLY');
    const entry = await this.prisma.contentEntry.findUnique({ where: { id: entryId } });
    if (!entry || entry.deletedAt) throw new NotFoundException('CONTENT_ENTRY_NOT_FOUND');
    const now = new Date();
    const updated = await this.prisma.contentEntry.update({
      where: { id: entryId },
      data: { deletedAt: now, status: 'TRASHED' },
    });
    const trash = await this.prisma.trashEntry.create({
      data: {
        entityType: 'CONTENT_ENTRY',
        entityId: entry.id,
        payload: { ...entry, createdAt: entry.createdAt.toISOString(), updatedAt: entry.updatedAt.toISOString(), deletedAt: null } as any,
        deletedById: actor.agentId,
        restoreUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      },
    });
    await this.audit.log({
      actorId: actor.agentId,
      actorRole: String(actor.role),
      action: 'content_entry.soft_delete',
      targetType: 'content_entry',
      targetId: entryId,
      metadata: { trashId: trash.id },
    });
    await this.trace.trace({ kind: 'content_entry.soft_deleted', data: { entryId, trashId: trash.id } });
    return { entry: updated, trash };
  }

  async listTrash() {
    return this.prisma.trashEntry.findMany({ orderBy: { deletedAt: 'desc' }, take: 100 });
  }

  async restoreTrash(actor: AuthenticatedMember, trashId: string) {
    if (actor.role !== AgentRole.DIRECTOR) throw new ForbiddenException('DIRECTOR_ONLY');
    const trash = await this.prisma.trashEntry.findUnique({ where: { id: trashId } });
    if (!trash) throw new NotFoundException('TRASH_NOT_FOUND');
    if (trash.purgedAt) throw new BadRequestException('TRASH_PURGED');
    if (trash.entityType === 'CONTENT_ENTRY') {
      await this.prisma.contentEntry.updateMany({
        where: { id: trash.entityId },
        data: { deletedAt: null, status: 'DRAFT' },
      });
    }
    const updated = await this.prisma.trashEntry.update({ where: { id: trashId }, data: { restoredAt: new Date() } });
    await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'trash.restore', targetType: 'trash_entry', targetId: trashId });
    return updated;
  }

  /** Bước 2: xóa cứng khỏi thùng rác. Chỉ Director. */
  async purgeTrash(actor: AuthenticatedMember, trashId: string) {
    if (actor.role !== AgentRole.DIRECTOR) throw new ForbiddenException('DIRECTOR_ONLY');
    const trash = await this.prisma.trashEntry.findUnique({ where: { id: trashId } });
    if (!trash) throw new NotFoundException('TRASH_NOT_FOUND');
    if (trash.purgedAt) return trash;
    if (trash.entityType === 'CONTENT_ENTRY') {
      await this.prisma.contentEntry.deleteMany({ where: { id: trash.entityId } });
    }
    const updated = await this.prisma.trashEntry.update({ where: { id: trashId }, data: { purgedAt: new Date() } });
    await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'trash.purge', targetType: 'trash_entry', targetId: trashId });
    return updated;
  }
}
