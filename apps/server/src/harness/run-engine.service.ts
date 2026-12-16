import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AgentRole } from '@clb/shared';
import { ChangeSetStatus, Prisma, RiskLevel, RunStatus, VerificationStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { AuditService } from '../audit/audit.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { redactValue } from '../common/redact';
import { NotificationService } from '../common/notification.service';
import { HarnessPolicyService } from './harness-policy.service';
import { ModelClientService, ModelUnavailableError } from './model-client.service';
import { VerificationService, detectPromptInjection } from './verification.service';
import { BudgetService } from './budget.service';
import { TraceService } from './trace.service';
import { MemoryService } from './memory.service';
import { ChangeSetService } from './change-set.service';

export interface CreateRunDto {
  agentId?: string;
  skillKey?: string;
  brief?: string;
  goal?: string;
  title?: string;
  channel?: string;
  targetId?: string;
  doneCriteria?: unknown;
  maxTokens?: number;
  maxCostUsd?: number;
  idempotencyKey?: string;
}

function digest(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex').slice(0, 32);
}

function parseJsonLoose(text: string): unknown {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  return JSON.parse(cleaned);
}

@Injectable()
export class RunEngineService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly policy: HarnessPolicyService,
    private readonly modelClient: ModelClientService,
    private readonly verification: VerificationService,
    private readonly budget: BudgetService,
    private readonly trace: TraceService,
    private readonly audit: AuditService,
    private readonly memory: MemoryService,
    private readonly changeSets: ChangeSetService,
    private readonly gateway: OfficeGateway,
    private readonly notifications: NotificationService,
  ) {}

  /** Restart server: run đang dở được đánh dấu INTERRUPTED, không tự chạy lại mù quáng. */
  async onModuleInit(): Promise<void> {
    const model = (this.prisma as unknown as { run?: { updateMany: (args: any) => Promise<any> } }).run;
    if (!model?.updateMany) return;
    try {
      const res = await model.updateMany({
        where: { status: { in: [RunStatus.QUEUED, RunStatus.RUNNING, RunStatus.VERIFYING] } },
        data: {
          status: RunStatus.INTERRUPTED,
          errorCode: 'SERVER_RESTART',
          errorReason: 'Server khởi động lại khi run đang chạy; cần người xem lại và chạy lại nếu cần.',
          finishedAt: new Date(),
        },
      });
      if (res?.count > 0) {
        await this.trace.trace({ kind: 'run.interrupted_on_startup', data: { count: res.count } });
      }
    } catch {
      // Không chặn khởi động nếu bảng chưa sẵn sàng (ví dụ test dùng mock).
    }
  }

  private async safeTrace(input: Parameters<TraceService['trace']>[0]) {
    await this.trace.trace(input);
  }

  async createRun(actor: AuthenticatedMember, dto: CreateRunDto) {
    const agentId = (dto?.agentId || '').trim();
    const skillKey = (dto?.skillKey || 'content.caption').trim();
    const goal = (dto?.goal || dto?.brief || '').trim();
    if (!agentId) throw new BadRequestException('agentId là bắt buộc');
    if (!goal) throw new BadRequestException('brief/goal là bắt buộc');
    if (goal.length > 4000) throw new BadRequestException('brief quá dài (tối đa 4000 ký tự)');

    // 1) Sandbox: quyền người yêu cầu + agent + skill.
    const { agent, profile, skill } = await this.policy.assertCanRun(actor, agentId, skillKey);

    // Idempotency: cùng key thì trả lại run cũ, không tạo run mới.
    const idemKey = (dto.idempotencyKey || '').trim() || null;
    if (idemKey) {
      const existing = await this.prisma.run.findUnique({ where: { idempotencyKey: idemKey } });
      if (existing) return this.getRunDetail(actor, existing.id);
    }

    const maxSteps = Math.min(Math.max(1, Number(profile.maxSteps) || 5), 20);
    const maxRetries = Math.min(Math.max(0, Number(profile.maxRetries) || 2), 5);
    const maxTokens = Math.min(Math.max(100, Number(dto.maxTokens) || profile.maxTokens), 100000);
    const maxCostUsd = Math.min(Math.max(0, Number(dto.maxCostUsd) || profile.maxCostUsd), 1000);
    const deadline = new Date(Date.now() + Math.max(1, profile.maxDurationSec || 60) * 1000);

    let run: any;
    try {
      run = await this.prisma.run.create({
        data: {
          agentId,
          agentProfileId: profile.id,
          requesterId: actor.agentId,
          requesterRole: String(actor.role),
          skillKey,
          skillId: skill.id,
          goal,
          doneCriteria: (dto.doneCriteria as Prisma.InputJsonValue) ?? undefined,
          status: RunStatus.QUEUED,
          maxSteps,
          maxRetries,
          deadline,
          maxTokens,
          maxCostUsd,
          input: redactValue({ brief: dto.brief ?? goal, title: dto.title, channel: dto.channel, targetId: dto.targetId }) as Prisma.InputJsonValue,
          idempotencyKey: idemKey,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002' && idemKey) {
        const existing = await this.prisma.run.findUnique({ where: { idempotencyKey: idemKey } });
        if (existing) return this.getRunDetail(actor, existing.id);
      }
      throw err;
    }

    // 2) Unit economics: kiểm ngân sách trước khi chạy.
    const budgetCheck = await this.budget.checkBeforeRun(agentId, profile);
    if (!budgetCheck.allowed) {
      const blocked = await this.prisma.run.update({
        where: { id: run.id },
        data: { status: RunStatus.BLOCKED, errorCode: budgetCheck.reason || 'BUDGET_EXCEEDED', errorReason: 'Chạm trần ngân sách, không tự vượt.', finishedAt: new Date() },
      });
      await this.safeTrace({ runId: run.id, kind: 'budget.blocked', message: budgetCheck.reason, data: { agentId } });
      await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'harness.run_blocked_budget', targetType: 'run', targetId: run.id, metadata: { reason: budgetCheck.reason } });
      this.gateway.broadcastHarnessRun?.({ runId: run.id, agentId, status: blocked.status, errorCode: blocked.errorCode });
      this.gateway.broadcastHarnessBudget?.({ agentId, reason: budgetCheck.reason, status: 'blocked' });
      return this.getRunDetail(actor, run.id);
    }

    run = await this.prisma.run.update({
      where: { id: run.id },
      data: { status: RunStatus.RUNNING, startedAt: new Date(), currentStep: 1 },
    });
    await this.safeTrace({ runId: run.id, kind: 'run.started', message: 'Bắt đầu run', data: { agentId, agentRole: agent.role, skillKey, requesterRole: String(actor.role), injectionInInput: detectPromptInjection(goal) } });
    this.gateway.broadcastHarnessRun?.({ runId: run.id, agentId, status: run.status, skillKey });

    const step = await this.prisma.runStep.create({
      data: {
        runId: run.id,
        stepIndex: 1,
        skillKey,
        status: 'RUNNING',
        input: redactValue({ brief: goal, title: dto.title, channel: dto.channel }) as Prisma.InputJsonValue,
      },
    });

    // 3) Sandbox: bọc brief thành dữ liệu ngoài, không đưa vào system prompt.
    const envelope = this.policy.wrapUntrusted('user_brief', goal);
    const injectionDetected = detectPromptInjection(goal);
    if (injectionDetected) {
      await this.safeTrace({ runId: run.id, kind: 'sandbox.untrusted_input_flagged', message: 'Phát hiện chỉ dẫn ẩn trong brief; đã cô lập như dữ liệu.', data: { source: 'user_brief', treatedAsInstruction: false } });
    }
    const approvedMemories = await this.memory.getApprovedForVerification();

    // Tool call: memory.read (chỉ đọc memory đã duyệt)
    try {
      await this.policy.assertToolAllowed('memory.read', skill.allowedTools);
      await this.prisma.toolCall.create({
        data: {
          runId: run.id,
          stepId: step.id,
          toolKey: 'memory.read',
          status: 'OK',
          inputDigest: digest({ approvedMemoryIds: approvedMemories.map((m) => m.id) }),
          resultSummary: `Đọc ${approvedMemories.length} mục bộ nhớ đã duyệt`,
          riskLevel: RiskLevel.LOW,
          requiresApproval: false,
        },
      });
    } catch (err) {
      return this.failRun(run, step, actor, 'TOOL_NOT_ALLOWED', (err as Error).message);
    }

    // 4) Model routing: chọn route theo tier của skill, chỉ dùng tên biến môi trường.
    const route = await this.prisma.modelRoute.findFirst({ where: { key: skill.modelTier, enabled: true } });
    const primaryModelVar = route?.primaryModelVar || profile.primaryModelVar || 'FREELLM_MODEL';
    const fallbackModelVar = route?.fallbackModelVar || profile.fallbackModelVar || null;
    const modelMaxTokens = Math.min(route?.maxTokens || 1200, maxTokens);

    const systemPrompt = this.policy.buildSystemPrompt(skill, approvedMemories.map((m) => ({ type: m.type, title: m.title, content: m.content, source: m.source })));
    const userPrompt = this.policy.buildUserMessage(envelope, { title: dto.title, channel: dto.channel });
    const messages = [
      { role: 'system' as const, content: systemPrompt },
      { role: 'user' as const, content: userPrompt },
    ];

    // 5) Loop Control: deadline, retry giới hạn, chuyển model dự phòng, phát hiện lặp.
    const loopCounts = new Map<string, number>();
    let modelResult: { content: string; model: string; tokensIn: number; tokensOut: number; estimatedTokens: boolean } | null = null;
    let lastErrorCode: string | null = null;
    let stoppedCode: string | null = null;
    let attempts = 0;
    let modelLatencyMs = 0;
    let modelAttempts = 0;
    const maxAttempts = 1 + maxRetries;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (Date.now() > deadline.getTime()) {
        stoppedCode = 'DEADLINE_EXCEEDED';
        break;
      }
      const modelVar = attempt === 1 ? primaryModelVar : (fallbackModelVar || primaryModelVar);
      attempts = attempt;
      try {
        const startedAt = Date.now();
        modelResult = await this.modelClient.call({
          modelVar,
          messages,
          maxTokens: modelMaxTokens,
        });
        modelLatencyMs = Date.now() - startedAt;
        modelAttempts = attempt;
        await this.safeTrace({ runId: run.id, kind: 'model.called', message: 'Gọi model thành công', data: { attempt, model: modelResult.model, modelVar, latencyMs: modelLatencyMs, tokensIn: modelResult.tokensIn, tokensOut: modelResult.tokensOut, estimatedTokens: modelResult.estimatedTokens } });
        break;
      } catch (err) {
        const code = err instanceof ModelUnavailableError ? err.code : 'MODEL_ERROR';
        lastErrorCode = code;
        // Cùng lỗi lặp lại (kể cả sau khi chuyển model dự phòng) thì dừng để tránh lặp vô hạn.
        const loopKey = `llm|${code}`;
        const count = (loopCounts.get(loopKey) || 0) + 1;
        loopCounts.set(loopKey, count);
        await this.safeTrace({ runId: run.id, kind: 'model.error', message: 'Model lỗi', data: { attempt, modelVar, code, sameErrorCount: count } });
        if (count >= 2) {
          stoppedCode = 'LOOP_DETECTED';
          break;
        }
      }
    }

    if (!modelResult) {
      const code = stoppedCode || lastErrorCode || 'MODEL_UNAVAILABLE';
      const reason = code === 'LOOP_DETECTED'
        ? 'Cùng lỗi model lặp lại nhiều lần; dừng để tránh lặp vô hạn.'
        : code === 'DEADLINE_EXCEEDED'
          ? 'Run vượt quá thời gian tối đa.'
          : 'Không gọi được model (kiểm tra FreeLLMAPI hoặc biến môi trường model).';
      return this.failRun(run, step, actor, code, reason, { attempts, nextStep: code === 'LOOP_DETECTED' ? 'Kiểm tra model dự phòng/cấu hình route rồi chạy lại.' : 'Bật FreeLLMAPI và cấu hình biến môi trường model.' });
    }

    // 6) Parse + schema check, tự sửa có giới hạn.
    let parsed: { title: string; caption: string } | null = null;
    let parseError: string | null = null;
    let lastRaw = modelResult.content;
    for (let fix = 0; fix <= maxRetries; fix += 1) {
      if (Date.now() > deadline.getTime()) {
        return this.failRun(run, step, actor, 'DEADLINE_EXCEEDED', 'Run vượt quá thời gian tối đa.');
      }
      try {
        const obj = parseJsonLoose(lastRaw);
        const schema = this.verification.validateSchema(obj);
        if (schema.ok) {
          parsed = schema.data!;
          break;
        }
        parseError = schema.error || 'OUTPUT_SCHEMA_INVALID';
      } catch {
        parseError = 'OUTPUT_NOT_JSON';
      }
      const loopKey = `parse|${parseError}`;
      const count = (loopCounts.get(loopKey) || 0) + 1;
      loopCounts.set(loopKey, count);
      await this.safeTrace({ runId: run.id, kind: 'verification.schema_failed', message: parseError, data: { fixAttempt: fix, sameErrorCount: count } });
      if (count >= 2) {
        return this.failRun(run, step, actor, 'LOOP_DETECTED', `Đầu ra sai schema lặp lại (${parseError}).`);
      }
      if (fix === maxRetries) break;
      // Gọi lại model để tự sửa, vẫn giới hạn bởi loop control ở trên.
      try {
        const repair = await this.modelClient.call({
          modelVar: fallbackModelVar || primaryModelVar,
          messages: [
            ...messages,
            { role: 'assistant' as const, content: lastRaw.slice(0, 2000) },
            { role: 'user' as const, content: `Lần trước sai (${parseError}). Chỉ trả về JSON hợp lệ dạng {"title":"...","caption":"..."} cho kết quả trên, không thêm chữ ngoài JSON.` },
          ],
          maxTokens: modelMaxTokens,
        });
        modelResult = repair;
        lastRaw = repair.content;
      } catch (err) {
        const code = err instanceof ModelUnavailableError ? err.code : 'MODEL_ERROR';
        return this.failRun(run, step, actor, code, 'Không gọi được model để sửa đầu ra.');
      }
    }
    if (!parsed) {
      return this.failRun(run, step, actor, 'OUTPUT_SCHEMA_INVALID', parseError || 'Đầu ra sai schema.');
    }

    // 7) Unit economics: ghi token/chi phí, kiểm trần run.
    const budget = await this.budget.recordUsage({
      runId: run.id,
      agentId,
      model: modelResult.model,
      tokensIn: modelResult.tokensIn,
      tokensOut: modelResult.tokensOut,
      estimatedTokens: modelResult.estimatedTokens,
    });
    const totalTokens = modelResult.tokensIn + modelResult.tokensOut;
    const updatedRun = await this.prisma.run.update({
      where: { id: run.id },
      data: {
        tokensIn: modelResult.tokensIn,
        tokensOut: modelResult.tokensOut,
        costUsd: budget.costUsd,
        estimatedCost: budget.estimated,
      },
    });

    if (totalTokens > maxTokens || budget.costUsd > maxCostUsd) {
      const code = totalTokens > maxTokens ? 'RUN_TOKEN_LIMIT' : 'RUN_COST_LIMIT';
      await this.prisma.runStep.update({ where: { id: step.id }, data: { status: 'BLOCKED', errorCode: code, model: modelResult.model, tokensIn: modelResult.tokensIn, tokensOut: modelResult.tokensOut, costUsd: budget.costUsd, estimated: budget.estimated, finishedAt: new Date() } });
      return this.failRun(updatedRun, step, actor, code, 'Chạm trần token/chi phí của run, không tự vượt.', { tokensIn: modelResult.tokensIn, tokensOut: modelResult.tokensOut, costUsd: budget.costUsd });
    }

    await this.prisma.run.update({ where: { id: run.id }, data: { status: RunStatus.VERIFYING } });

    // 8) Verification: rule engine trước; critic là tùy chọn.
    const outcome = this.verification.verifyCaption({
      title: parsed.title,
      caption: parsed.caption,
      brief: goal,
      approvedMemories: approvedMemories.map((m) => ({ type: m.type, title: m.title, content: m.content, source: m.source })),
    });

    let criticIndependent: boolean | undefined;
    let criticNote = 'Critic model chưa cấu hình (dùng rule engine).';
    if ((process.env.HARNESS_CRITIC_ENABLED || '').toLowerCase() === 'true') {
      const criticRoute = await this.prisma.modelRoute.findFirst({ where: { key: 'CRITIC', enabled: true } });
      const criticVar = criticRoute?.primaryModelVar || 'FREELLM_MODEL_CRITIC';
      if ((process.env[criticVar] || '').trim()) {
        try {
          const criticRes = await this.modelClient.call({
            modelVar: criticVar,
            messages: [
              { role: 'system' as const, content: 'Bạn là agent phản biện độc lập. Chỉ chỉ ra lỗi cụ thể (bịa số, cam kết, sai giọng). Không tự duyệt thay người. Trả lời ngắn gọn JSON {"ok":boolean,"issues":string[]}.' },
              { role: 'user' as const, content: JSON.stringify({ title: parsed.title, caption: parsed.caption }) },
            ],
            maxTokens: 500,
          });
          criticIndependent = criticRes.model !== modelResult.model;
          criticNote = criticIndependent
            ? 'Critic dùng model độc lập.'
            : 'Cùng model với bản sinh chính, không độc lập hoàn toàn.';
          await this.safeTrace({ runId: run.id, kind: 'verification.critic', message: criticNote, data: { criticIndependent, criticModelVar: criticVar } });
        } catch {
          criticNote = 'Không gọi được critic model; chỉ dùng rule engine.';
          await this.safeTrace({ runId: run.id, kind: 'verification.critic_failed', message: criticNote });
        }
      }
    }

    const verificationRecord = await this.prisma.verificationResult.create({
      data: {
        runId: run.id,
        status: outcome.status as VerificationStatus,
        checks: outcome.checks as any,
        findings: outcome.findings as any,
        source: 'rule_engine',
        criticIndependent: criticIndependent ?? null,
        criticNote,
      },
    });

    await this.prisma.runStep.update({
      where: { id: step.id },
      data: {
        status: 'COMPLETED',
        output: { title: parsed.title, caption: parsed.caption } as any,
        model: modelResult.model,
        tokensIn: modelResult.tokensIn,
        tokensOut: modelResult.tokensOut,
        costUsd: budget.costUsd,
        estimated: budget.estimated,
        latencyMs: modelLatencyMs,
        verificationStatus: outcome.status,
        finishedAt: new Date(),
      },
    });
    await this.safeTrace({ runId: run.id, kind: 'verification.completed', message: `Verification ${outcome.status}`, data: { status: outcome.status, findings: outcome.findings, checks: outcome.checks, criticIndependent: criticIndependent ?? null, criticNote } });

    // 9) Change set + human-in-the-loop (chỉ với skill tạo nội dung).
    if (skill.key === 'content.caption' || skill.key === 'marketing.plan') {
      try {
        await this.policy.assertToolAllowed('content.propose', skill.allowedTools);
        await this.prisma.toolCall.create({
          data: {
            runId: run.id,
            stepId: step.id,
            toolKey: 'content.propose',
            status: 'OK',
            inputDigest: digest({ title: parsed.title, caption: parsed.caption }),
            resultSummary: 'Đề xuất nội dung, chờ duyệt change set',
            riskLevel: RiskLevel.MEDIUM,
            requiresApproval: true,
          },
        });
      } catch (err) {
        return this.failRun(updatedRun, step, actor, 'TOOL_NOT_ALLOWED', (err as Error).message);
      }

      let before: { title: string; caption: string; channel?: string | null } | null = null;
      if (dto.targetId) {
        const entry = await this.prisma.contentEntry.findUnique({ where: { id: dto.targetId } });
        if (entry && !entry.deletedAt) before = { title: entry.title, caption: entry.caption, channel: entry.channel ?? null };
      }
      const riskLevel: RiskLevel = outcome.status === 'BLOCK' ? RiskLevel.HIGH : outcome.status === 'WARNING' ? RiskLevel.MEDIUM : (skill.riskLevel as RiskLevel);
      const cs = await this.changeSets.proposeFromRun({
        kind: skill.key === 'marketing.plan' ? 'POST' : 'CAPTION',
        title: parsed.title,
        summary: `Đề xuất từ ${agent.role} qua kỹ năng ${skill.key}`,
        agentId: agent.id,
        requesterId: actor.agentId,
        requesterRole: String(actor.role),
        skillKey: skill.key,
        runId: run.id,
        targetId: before ? dto.targetId : null,
        riskLevel,
        verificationStatus: outcome.status as VerificationStatus,
        verification: { status: outcome.status, checks: outcome.checks, findings: outcome.findings, criticNote, source: 'harness_verification' },
        tokensIn: modelResult.tokensIn,
        tokensOut: modelResult.tokensOut,
        costUsd: budget.costUsd,
        proposed: { title: parsed.title, caption: parsed.caption, channel: dto.channel ?? null },
        before,
      });
      const csId = cs?.id ?? null;
      const runStatus = cs?.status === ChangeSetStatus.APPLIED ? RunStatus.SUCCEEDED : RunStatus.WAITING_APPROVAL;
      await this.prisma.run.update({
        where: { id: run.id },
        data: { status: runStatus, output: { changeSetId: csId, verificationStatus: outcome.status } as any, ...(runStatus === RunStatus.SUCCEEDED ? { finishedAt: new Date() } : {}) },
      });
      await this.safeTrace({ runId: run.id, changeSetId: csId, kind: runStatus === RunStatus.WAITING_APPROVAL ? 'run.waiting_approval' : 'run.succeeded', message: 'Run tạo change set', data: { changeSetId: csId, riskLevel, verificationStatus: outcome.status } });
      await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'harness.run_finished', targetType: 'run', targetId: run.id, metadata: { status: runStatus, changeSetId: csId, verificationStatus: outcome.status } });
      this.gateway.broadcastHarnessRun?.({ runId: run.id, agentId, status: runStatus, changeSetId: csId });
      return this.getRunDetail(actor, run.id);
    }

    // Skill không tạo change set: kết thúc với output trong run.
    const done = await this.prisma.run.update({
      where: { id: run.id },
      data: { status: RunStatus.SUCCEEDED, finishedAt: new Date(), output: { title: parsed.title, caption: parsed.caption, verificationStatus: outcome.status } as any },
    });
    await this.safeTrace({ runId: run.id, kind: 'run.succeeded', message: 'Run hoàn tất', data: { verificationStatus: outcome.status } });
    await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'harness.run_finished', targetType: 'run', targetId: run.id, metadata: { status: done.status } });
    this.gateway.broadcastHarnessRun?.({ runId: run.id, agentId, status: done.status });
    return this.getRunDetail(actor, run.id);
  }

  private async failRun(
    run: any,
    step: any,
    actor: AuthenticatedMember,
    errorCode: string,
    errorReason: string,
    extra: Record<string, unknown> = {},
  ) {
    const status = errorCode === 'RUN_TOKEN_LIMIT' || errorCode === 'RUN_COST_LIMIT' || errorCode === 'DEADLINE_EXCEEDED'
      ? RunStatus.BLOCKED
      : RunStatus.FAILED;
    await this.prisma.runStep.update({
      where: { id: step.id },
      data: { status: 'FAILED', errorCode, errorReason, finishedAt: new Date() },
    }).catch(() => undefined);
    const updated = await this.prisma.run.update({
      where: { id: run.id },
      data: { status, errorCode, errorReason, finishedAt: new Date() },
    });
    await this.safeTrace({ runId: run.id, kind: status === RunStatus.BLOCKED ? 'run.blocked' : 'run.failed', message: errorReason, data: { errorCode, ...extra } });
    await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'harness.run_failed', targetType: 'run', targetId: run.id, metadata: { errorCode, status } });
    this.gateway.broadcastHarnessRun?.({ runId: run.id, agentId: run.agentId, status: updated.status, errorCode });
    this.notifications.notify({
      category: 'run_error',
      kind: 'warn',
      key: `run_error:${run.id}`,
      text: `Run ${run.skillKey || ''} của agent bị ${updated.status}: ${errorCode}`,
    });
    return this.getRunDetail(actor, run.id);
  }

  async cancelRun(actor: AuthenticatedMember, runId: string) {
    const run = await this.prisma.run.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException('Không tìm thấy run');
    if (actor.role !== AgentRole.DIRECTOR && run.requesterId !== actor.agentId) {
      throw new ForbiddenException('RUN_FORBIDDEN');
    }
    const terminal: RunStatus[] = [RunStatus.SUCCEEDED, RunStatus.FAILED, RunStatus.CANCELLED, RunStatus.BLOCKED, RunStatus.INTERRUPTED];
    if (terminal.includes(run.status)) {
      throw new BadRequestException(`RUN_ALREADY_TERMINAL:${run.status}`);
    }
    const updated = await this.prisma.run.update({
      where: { id: runId },
      data: { status: RunStatus.CANCELLED, errorCode: 'RUN_CANCELLED', errorReason: 'Người dùng hủy run', finishedAt: new Date() },
    });
    await this.prisma.changeSet.updateMany({
      where: { runId, status: { in: [ChangeSetStatus.PENDING_APPROVAL, ChangeSetStatus.CHANGES_REQUESTED] } },
      data: { status: ChangeSetStatus.CANCELLED },
    });
    await this.safeTrace({ runId, kind: 'run.cancelled', message: 'Run bị hủy', data: { actorRole: String(actor.role) } });
    await this.audit.log({ actorId: actor.agentId, actorRole: String(actor.role), action: 'harness.run_cancelled', targetType: 'run', targetId: runId });
    this.gateway.broadcastHarnessRun?.({ runId, agentId: run.agentId, status: updated.status });
    return this.getRunDetail(actor, runId);
  }

  async getRunDetail(actor: AuthenticatedMember, runId: string) {
    const run = await this.prisma.run.findUnique({
      where: { id: runId },
      include: {
        agent: { select: { id: true, role: true, realUserName: true } },
        steps: { orderBy: { stepIndex: 'asc' }, include: { toolCalls: true } },
        toolCalls: { orderBy: { createdAt: 'asc' } },
        verificationResults: { orderBy: { createdAt: 'asc' } },
        changeSets: { include: { items: { orderBy: { itemKey: 'asc' } }, approvals: { orderBy: { createdAt: 'desc' } } } },
        traceEvents: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!run) throw new NotFoundException('Không tìm thấy run');
    const isDirector = actor.role === AgentRole.DIRECTOR;
    if (!isDirector && run.requesterId !== actor.agentId && run.agentId !== actor.agentId) {
      throw new ForbiddenException('RUN_FORBIDDEN');
    }
    return run;
  }

  async getTrace(actor: AuthenticatedMember, runId: string) {
    const run = await this.getRunDetail(actor, runId);
    return {
      runId: run.id,
      status: run.status,
      agent: run.agent,
      steps: run.steps,
      toolCalls: run.toolCalls,
      verificationResults: run.verificationResults,
      traceEvents: run.traceEvents,
    };
  }

  async listRuns(actor: AuthenticatedMember, filters: { status?: string; agentId?: string; limit?: number; from?: string; to?: string } = {}) {
    const where: any = {};
    if (actor.role !== AgentRole.DIRECTOR) {
      where.OR = [{ requesterId: actor.agentId }, { agentId: actor.agentId }];
    }
    if (filters.status) where.status = String(filters.status).toUpperCase();
    if (filters.agentId) where.agentId = filters.agentId;
    if (filters.from || filters.to) {
      where.createdAt = {
        ...(filters.from ? { gte: new Date(filters.from) } : {}),
        ...(filters.to ? { lte: new Date(filters.to) } : {}),
      };
    }
    const rows = await this.prisma.run.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(Number(filters.limit) || 50, 1), 100),
      include: {
        agent: { select: { id: true, role: true, realUserName: true } },
        changeSets: { select: { id: true, status: true, riskLevel: true, verificationStatus: true, kind: true } },
      },
    });
    return rows;
  }
}
