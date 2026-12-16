import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { HarnessDirectorGuard, HarnessMemberGuard } from './harness.guards';
import { RunEngineService } from './run-engine.service';
import { ChangeSetService } from './change-set.service';
import { MemoryService } from './memory.service';
import { BudgetService } from './budget.service';
import { AuditService } from '../audit/audit.service';
import { HealthService } from '../health/health.service';

interface RequestWithMember {
  member: AuthenticatedMember;
}

const PUBLIC_STATE_LABEL: Record<string, string> = {
  IDLE: 'Rảnh',
  RUNNING: 'Đang chạy',
  WAITING_APPROVAL: 'Chờ duyệt',
  ERROR: 'Lỗi',
  BLOCKED: 'Bị chặn',
  RECENTLY_DONE: 'Hoàn thành gần đây',
};

function publicHarnessState(
  status: string | null | undefined,
  finishedAt: Date | null | undefined,
  now = Date.now(),
): string {
  switch (status) {
    case 'QUEUED':
    case 'RUNNING':
    case 'VERIFYING':
      return 'RUNNING';
    case 'WAITING_APPROVAL':
    case 'WAITING_INPUT':
      return 'WAITING_APPROVAL';
    case 'FAILED':
    case 'INTERRUPTED':
      return 'ERROR';
    case 'BLOCKED':
      return 'BLOCKED';
    case 'CANCELLED':
      return 'IDLE';
    case 'SUCCEEDED':
      return finishedAt && now - new Date(finishedAt).getTime() <= 10 * 60 * 1000 ? 'RECENTLY_DONE' : 'IDLE';
    default:
      return 'IDLE';
  }
}

@Controller('harness')
export class HarnessController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly runs: RunEngineService,
    private readonly changeSets: ChangeSetService,
    private readonly memory: MemoryService,
    private readonly budget: BudgetService,
    private readonly audit: AuditService,
    private readonly health: HealthService,
  ) {}

  // ===== Công khai (không lộ nội dung): trạng thái ngắn cho 3D =====
  @Get('public/status')
  async publicStatus() {
    const agents = await this.prisma.agent.findMany({
      orderBy: { deskIndex: 'asc' },
      select: { id: true, role: true },
    });
    const recentRuns = await this.prisma.run.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 200,
      select: { id: true, agentId: true, status: true, updatedAt: true, finishedAt: true },
    });
    const latestByAgent = new Map<string, (typeof recentRuns)[number]>();
    for (const run of recentRuns) {
      if (!latestByAgent.has(run.agentId)) latestByAgent.set(run.agentId, run);
    }
    const now = Date.now();
    return agents.map((agent) => {
      const run = latestByAgent.get(agent.id);
      const state = publicHarnessState(run?.status, run?.finishedAt, now);
      return {
        agentId: agent.id,
        role: agent.role,
        state,
        label: PUBLIC_STATE_LABEL[state] || PUBLIC_STATE_LABEL.IDLE,
        since: run ? (run.finishedAt || run.updatedAt).toISOString() : null,
      };
    });
  }

  // ===== Runs =====
  @Post('runs')
  @UseGuards(HarnessMemberGuard)
  createRun(
    @Req() req: RequestWithMember,
    @Body() body: Record<string, unknown>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.runs.createRun(req.member, { ...(body as any), idempotencyKey: idempotencyKey || (body as any)?.idempotencyKey });
  }

  @Get('runs')
  @UseGuards(HarnessMemberGuard)
  listRuns(
    @Req() req: RequestWithMember,
    @Query('status') status?: string,
    @Query('agentId') agentId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    return this.runs.listRuns(req.member, {
      status,
      agentId,
      from,
      to,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('runs/:id')
  @UseGuards(HarnessMemberGuard)
  getRun(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.runs.getRunDetail(req.member, id);
  }

  @Get('runs/:id/trace')
  @UseGuards(HarnessMemberGuard)
  getRunTrace(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.runs.getTrace(req.member, id);
  }

  @Post('runs/:id/cancel')
  @UseGuards(HarnessMemberGuard)
  cancelRun(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.runs.cancelRun(req.member, id);
  }

  // ===== Change sets / approval / undo =====
  @Get('change-sets')
  @UseGuards(HarnessMemberGuard)
  listChangeSets(
    @Req() req: RequestWithMember,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('riskLevel') riskLevel?: string,
    @Query('agentId') agentId?: string,
  ) {
    return this.changeSets.listAccessible(req.member, {
      limit: limit ? Number(limit) : 50,
      status,
      riskLevel,
      agentId,
    });
  }

  @Get('change-sets/:id')
  @UseGuards(HarnessMemberGuard)
  getChangeSet(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.changeSets.getOne(req.member, id);
  }

  @Post('change-sets/:id/approve')
  @UseGuards(HarnessMemberGuard)
  approve(
    @Req() req: RequestWithMember,
    @Param('id') id: string,
    @Body() body: { mode?: 'full' | 'partial'; itemKeys?: string[]; reason?: string },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.changeSets.approve(req.member, id, body || {}, idempotencyKey);
  }

  @Post('change-sets/:id/reject')
  @UseGuards(HarnessMemberGuard)
  reject(
    @Req() req: RequestWithMember,
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.changeSets.rejectOrRequestChanges(req.member, id, 'REJECT', body?.reason, idempotencyKey);
  }

  @Post('change-sets/:id/request-changes')
  @UseGuards(HarnessMemberGuard)
  requestChanges(
    @Req() req: RequestWithMember,
    @Param('id') id: string,
    @Body() body: { reason?: string },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.changeSets.rejectOrRequestChanges(req.member, id, 'REQUEST_CHANGES', body?.reason, idempotencyKey);
  }

  @Post('change-sets/:id/apply')
  @UseGuards(HarnessMemberGuard)
  apply(@Req() req: RequestWithMember, @Param('id') id: string, @Headers('idempotency-key') idempotencyKey?: string) {
    return this.changeSets.apply(req.member, id, idempotencyKey);
  }

  @Post('change-sets/:id/undo')
  @UseGuards(HarnessMemberGuard)
  undo(@Req() req: RequestWithMember, @Param('id') id: string, @Headers('idempotency-key') idempotencyKey?: string) {
    return this.changeSets.undo(req.member, id, idempotencyKey);
  }

  // ===== Content entries + trash (DirectorOnly) =====
  @Get('content-entries')
  @UseGuards(HarnessDirectorGuard)
  listEntries(@Query('includeDeleted') includeDeleted?: string) {
    return this.changeSets.listEntries(includeDeleted === 'true' || includeDeleted === '1');
  }

  @Delete('content-entries/:id')
  @UseGuards(HarnessDirectorGuard)
  softDeleteEntry(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.changeSets.softDeleteEntry(req.member, id);
  }

  @Get('trash')
  @UseGuards(HarnessDirectorGuard)
  listTrash() {
    return this.changeSets.listTrash();
  }

  @Post('trash/:id/restore')
  @UseGuards(HarnessDirectorGuard)
  restoreTrash(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.changeSets.restoreTrash(req.member, id);
  }

  @Post('trash/:id/purge')
  @UseGuards(HarnessDirectorGuard)
  purgeTrash(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.changeSets.purgeTrash(req.member, id);
  }

  // ===== Tổng quan Admin Harness Console (DirectorOnly) =====
  @Get('overview')
  @UseGuards(HarnessDirectorGuard)
  async overview() {
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const [runGroups, csGroups, pendingByRisk, todayRows, monthRows, budgets, health] = await Promise.all([
      this.prisma.run.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.changeSet.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.changeSet.groupBy({ by: ['riskLevel'], where: { status: 'PENDING_APPROVAL' }, _count: { _all: true } }),
      this.prisma.costLedger.findMany({ where: { createdAt: { gte: startOfDay } } }),
      this.prisma.costLedger.findMany({ where: { createdAt: { gte: startOfMonth } } }),
      this.budget.getOverview(),
      this.health.getHealth(),
    ]);

    const byStatus: Record<string, number> = {};
    for (const g of runGroups) byStatus[String(g.status)] = g._count._all;
    const csByStatus: Record<string, number> = {};
    for (const g of csGroups) csByStatus[String(g.status)] = g._count._all;
    const pendingRisk: Record<string, number> = {};
    for (const g of pendingByRisk) pendingRisk[String(g.riskLevel)] = g._count._all;

    const sumCost = (rows: typeof todayRows) => ({
      tokens: rows.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0),
      tokensIn: rows.reduce((s, r) => s + r.tokensIn, 0),
      tokensOut: rows.reduce((s, r) => s + r.tokensOut, 0),
      costUsd: Number(rows.reduce((s, r) => s + r.costUsd, 0).toFixed(6)),
      estimated: rows.some((r) => r.estimated) || Number(process.env.HARNESS_COST_PER_1K_TOKENS_USD || 0) <= 0,
    });

    return {
      timestamp: now.toISOString(),
      runs: {
        byStatus,
        running: (byStatus.QUEUED || 0) + (byStatus.RUNNING || 0) + (byStatus.VERIFYING || 0),
        waitingApproval: (byStatus.WAITING_APPROVAL || 0) + (byStatus.WAITING_INPUT || 0),
        failed: (byStatus.FAILED || 0) + (byStatus.INTERRUPTED || 0),
        blocked: byStatus.BLOCKED || 0,
        succeeded: byStatus.SUCCEEDED || 0,
        total: Object.values(byStatus).reduce((s, n) => s + n, 0),
      },
      changeSets: {
        byStatus: csByStatus,
        pending: csByStatus.PENDING_APPROVAL || 0,
        pendingByRisk: pendingRisk,
      },
      costs: {
        today: sumCost(todayRows),
        month: sumCost(monthRows),
        priceConfigured: Number(process.env.HARNESS_COST_PER_1K_TOKENS_USD || 0) > 0,
      },
      budgets: {
        rows: budgets,
        alerts: budgets.filter((b) => b.status === 'warning' || b.status === 'exceeded'),
      },
      health: {
        status: health.status,
        timestamp: health.timestamp,
        memory: health.memory,
        checks: Object.fromEntries(
          Object.entries(health.checks).map(([k, v]) => [k, { status: v.status, latencyMs: (v as any).latencyMs ?? 0 }]),
        ),
      },
      config: {
        contentApproverEnabled: (process.env.HARNESS_CONTENT_APPROVER_ENABLED || '').toLowerCase() === 'true',
        autoApplyLow: (process.env.HARNESS_AUTO_APPLY_LOW || '').toLowerCase() === 'true',
        costPer1kConfigured: Number(process.env.HARNESS_COST_PER_1K_TOKENS_USD || 0) > 0,
      },
    };
  }

  @Get('agents/:id/summary')
  @UseGuards(HarnessDirectorGuard)
  async agentSummary(@Param('id') id: string) {
    const profile = await this.prisma.agentProfile.findFirst({
      where: { OR: [{ id }, { agentId: id }] },
      include: {
        agent: { select: { id: true, role: true, realUserName: true, deskIndex: true } },
        skills: { include: { skill: true } },
      },
    });
    const agentId = profile?.agentId || id;
    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const [runs, pendingChangeSets, todayRows] = await Promise.all([
      this.prisma.run.findMany({
        where: { agentId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: { changeSets: { select: { id: true, status: true, riskLevel: true } } },
      }),
      this.prisma.changeSet.findMany({
        where: { agentId, status: { in: ['PENDING_APPROVAL', 'PARTIALLY_APPROVED', 'APPROVED'] } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: { items: { orderBy: { itemKey: 'asc' } } },
      }),
      this.prisma.costLedger.findMany({ where: { agentId, createdAt: { gte: startOfDay } } }),
    ]);
    return {
      profile,
      agentId,
      currentRun: runs[0] || null,
      recentRuns: runs,
      pendingChangeSets,
      today: {
        tokens: todayRows.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0),
        costUsd: Number(todayRows.reduce((s, r) => s + r.costUsd, 0).toFixed(6)),
        estimated: todayRows.some((r) => r.estimated) || Number(process.env.HARNESS_COST_PER_1K_TOKENS_USD || 0) <= 0,
      },
    };
  }

  // ===== Trace / audit (DirectorOnly) =====
  @Get('traces')
  @UseGuards(HarnessDirectorGuard)
  async listTraces(@Query('runId') runId?: string, @Query('limit') limit?: string) {
    return this.prisma.traceEvent.findMany({
      where: runId ? { runId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 100, 1), 200),
    });
  }

  @Get('audit-logs')
  @UseGuards(HarnessDirectorGuard)
  async listAuditLogs(
    @Query('limit') limit?: string,
    @Query('actorId') actorId?: string,
    @Query('action') action?: string,
    @Query('targetType') targetType?: string,
    @Query('targetId') targetId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const where: any = {};
    if (actorId) where.actorId = actorId;
    if (action) where.action = { contains: action, mode: 'insensitive' };
    if (targetType) where.targetType = targetType;
    if (targetId) where.targetId = targetId;
    if (from || to) {
      where.createdAt = {
        ...(from ? { gte: new Date(from) } : {}),
        ...(to ? { lte: new Date(to) } : {}),
      };
    }
    return this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 100, 1), 200),
    });
  }

  // ===== Registry (DirectorOnly) =====
  @Get('agents')
  @UseGuards(HarnessDirectorGuard)
  async listProfiles() {
    const profiles = await this.prisma.agentProfile.findMany({
      include: {
        agent: { select: { id: true, role: true, realUserName: true, deskIndex: true } },
        skills: { include: { skill: true } },
        runs: { orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, status: true, createdAt: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
    return profiles;
  }

  @Put('agents/:id')
  @UseGuards(HarnessDirectorGuard)
  async updateProfile(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: any) {
    const profile = await this.prisma.agentProfile.findFirst({
      where: { OR: [{ id }, { agentId: id }] },
      include: { agent: { select: { role: true } } },
    });
    if (!profile) throw new NotFoundException('Không tìm thấy AgentProfile');
    const data: any = {};
    const changes: Record<string, unknown> = {};
    if (body?.enabled !== undefined) {
      data.enabled = Boolean(body.enabled);
      changes.enabled = data.enabled;
    }
    const numeric: Array<[string, number, number]> = [
      ['maxSteps', 1, 20],
      ['maxRetries', 0, 5],
      ['maxTokens', 100, 100000],
      ['maxCostUsd', 0, 1000],
      ['maxDurationSec', 5, 3600],
    ];
    for (const [key, min, max] of numeric) {
      if (body?.[key] !== undefined) {
        const n = Number(body[key]);
        if (!Number.isFinite(n) || n < min || n > max) {
          throw new BadRequestException(`${key} phải nằm trong khoảng ${min}..${max}`);
        }
        data[key] = key === 'maxCostUsd' ? n : Math.round(n);
        changes[key] = data[key];
      }
    }
    if (Object.keys(data).length === 0) throw new BadRequestException('Không có trường hợp lệ để cập nhật');
    const updated = await this.prisma.agentProfile.update({
      where: { id: profile.id },
      data,
      include: { agent: { select: { id: true, role: true, realUserName: true, deskIndex: true } } },
    });
    await this.audit.log({
      actorId: req.member.agentId,
      actorRole: String(req.member.role),
      action: 'agent_profile.updated',
      targetType: 'agent_profile',
      targetId: profile.id,
      metadata: { role: profile.agent.role, changes },
    });
    return updated;
  }

  @Get('skills')
  @UseGuards(HarnessDirectorGuard)
  listSkills() {
    return this.prisma.skillDefinition.findMany({ orderBy: { key: 'asc' } });
  }

  @Put('skills/:id')
  @UseGuards(HarnessDirectorGuard)
  async updateSkill(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: any) {
    const skill = await this.prisma.skillDefinition.findUnique({ where: { id } });
    if (!skill) throw new NotFoundException('Không tìm thấy kỹ năng');
    const data: any = {};
    const changes: Record<string, unknown> = {};
    if (body?.enabled !== undefined) {
      data.enabled = Boolean(body.enabled);
      changes.enabled = data.enabled;
    }
    if (body?.maxSteps !== undefined) {
      const n = Number(body.maxSteps);
      if (!Number.isFinite(n) || n < 1 || n > 20) throw new BadRequestException('maxSteps phải nằm trong khoảng 1..20');
      data.maxSteps = Math.round(n);
      changes.maxSteps = data.maxSteps;
    }
    if (Object.keys(data).length === 0) throw new BadRequestException('Không có trường hợp lệ để cập nhật');
    const updated = await this.prisma.skillDefinition.update({ where: { id }, data });
    await this.audit.log({
      actorId: req.member.agentId,
      actorRole: String(req.member.role),
      action: 'skill_definition.updated',
      targetType: 'skill_definition',
      targetId: id,
      metadata: { key: skill.key, changes },
    });
    return updated;
  }

  @Get('tools')
  @UseGuards(HarnessDirectorGuard)
  listTools() {
    return this.prisma.toolDefinition.findMany({ orderBy: { key: 'asc' } });
  }

  @Get('model-routes')
  @UseGuards(HarnessDirectorGuard)
  listModelRoutes() {
    return this.prisma.modelRoute.findMany({ orderBy: { key: 'asc' } });
  }

  // ===== Budget / cost (DirectorOnly) =====
  @Get('budgets')
  @UseGuards(HarnessDirectorGuard)
  async listBudgets() {
    return this.budget.getOverview();
  }

  @Put('budgets')
  @UseGuards(HarnessDirectorGuard)
  async upsertBudget(@Req() req: RequestWithMember, @Body() body: { scope?: string; scopeKey?: string; limitTokens?: number | null; limitCostUsd?: number | null; alertThreshold?: number; enabled?: boolean }) {
    const scope = String(body?.scope || '').toUpperCase();
    const scopeKey = String(body?.scopeKey || '').trim();
    if (!['RUN', 'AGENT', 'DAY', 'MONTH'].includes(scope) || !scopeKey) {
      throw new BadRequestException('scope/scopeKey không hợp lệ');
    }
    const limitTokens = body?.limitTokens === null || body?.limitTokens === undefined ? undefined : Number(body.limitTokens);
    const limitCostUsd = body?.limitCostUsd === null || body?.limitCostUsd === undefined ? undefined : Number(body.limitCostUsd);
    if (limitTokens !== undefined && (!Number.isFinite(limitTokens) || limitTokens < 0)) {
      throw new BadRequestException('limitTokens phải là số không âm');
    }
    if (limitCostUsd !== undefined && (!Number.isFinite(limitCostUsd) || limitCostUsd < 0)) {
      throw new BadRequestException('limitCostUsd phải là số không âm');
    }
    if (body?.alertThreshold !== undefined) {
      const t = Number(body.alertThreshold);
      if (!Number.isFinite(t) || t <= 0 || t > 1) throw new BadRequestException('alertThreshold phải trong khoảng (0, 1]');
    }
    const existing = await this.prisma.budget.findUnique({ where: { scope_scopeKey: { scope: scope as any, scopeKey } } });
    const saved = await this.prisma.budget.upsert({
      where: { scope_scopeKey: { scope: scope as any, scopeKey } },
      create: {
        scope: scope as any,
        scopeKey,
        limitTokens: limitTokens ?? null,
        limitCostUsd: limitCostUsd ?? null,
        alertThreshold: body.alertThreshold ?? 0.8,
        enabled: body.enabled ?? true,
      },
      update: {
        ...(limitTokens !== undefined ? { limitTokens } : {}),
        ...(limitCostUsd !== undefined ? { limitCostUsd } : {}),
        ...(body.alertThreshold !== undefined ? { alertThreshold: Number(body.alertThreshold) } : {}),
        ...(body.enabled !== undefined ? { enabled: Boolean(body.enabled) } : {}),
      },
    });
    await this.audit.log({
      actorId: req.member.agentId,
      actorRole: String(req.member.role),
      action: existing ? 'budget.updated' : 'budget.created',
      targetType: 'budget',
      targetId: saved.id,
      metadata: { scope, scopeKey, limitTokens: saved.limitTokens, limitCostUsd: saved.limitCostUsd, alertThreshold: saved.alertThreshold, enabled: saved.enabled },
    });
    return saved;
  }

  @Get('costs')
  @UseGuards(HarnessDirectorGuard)
  async listCosts(@Query('agentId') agentId?: string, @Query('limit') limit?: string) {
    return this.prisma.costLedger.findMany({
      where: agentId ? { agentId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(limit) || 100, 1), 200),
    });
  }

  // ===== Project memory (DirectorOnly) =====
  @Get('memory')
  @UseGuards(HarnessDirectorGuard)
  listMemory() {
    return this.memory.list();
  }

  @Post('memory')
  @UseGuards(HarnessDirectorGuard)
  createMemory(@Req() req: RequestWithMember, @Body() body: any) {
    return this.memory.create(req.member, body || {});
  }

  @Post('memory/import-knowledge')
  @UseGuards(HarnessDirectorGuard)
  importKnowledge(@Req() req: RequestWithMember) {
    return this.memory.importKnowledgeSample(req.member);
  }

  @Put('memory/:id')
  @UseGuards(HarnessDirectorGuard)
  updateMemory(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: any) {
    return this.memory.update(req.member, id, body || {});
  }

  @Post('memory/:id/approve')
  @UseGuards(HarnessDirectorGuard)
  approveMemory(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.memory.approve(req.member, id);
  }

  @Post('memory/:id/archive')
  @UseGuards(HarnessDirectorGuard)
  archiveMemory(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.memory.archive(req.member, id);
  }
}
