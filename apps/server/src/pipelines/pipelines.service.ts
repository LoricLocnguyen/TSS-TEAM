import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AgentRole as PrismaAgentRole,
  Prisma,
  StepStatus as PrismaStepStatus,
} from '@prisma/client';
import {
  AGENT_ROLE_BY_KEY,
  AgentRole,
  StepStatus,
} from '@clb/shared';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { InternalEventsService } from '../events/internal-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { IdempotencyService } from '../common/idempotency.service';

export interface CreatePipelineStepInput {
  title: string;
  assignedRole: AgentRole;
  inputPayload?: unknown;
}

export interface CreatePipelineInput {
  title: string;
  description?: string;
  steps: CreatePipelineStepInput[];
}

@Injectable()
export class PipelinesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: OfficeGateway,
    private readonly internalEvents: InternalEventsService,
    private readonly idempotency: IdempotencyService,
  ) {}

  async findAll() {
    return this.prisma.taskPipeline.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: {
            assignedAgent: {
              select: {
                id: true,
                role: true,
                realUserName: true,
                deskIndex: true,
                status: true,
              },
            },
          },
        },
        logs: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async findAllPublic() {
    const rows = await this.prisma.taskPipeline.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        title: true,
        currentStep: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        steps: {
          orderBy: { stepOrder: 'asc' },
          select: {
            id: true,
            pipelineId: true,
            stepOrder: true,
            title: true,
            status: true,
            assignedAgentId: true,
            startedAt: true,
            completedAt: true,
            assignedAgent: {
              select: {
                id: true,
                role: true,
                realUserName: true,
                deskIndex: true,
                status: true,
              },
            },
          },
        },
      },
    });
    return rows.map((p) => this.toPublicPipeline(p));
  }

  async findOne(id: string) {
    const pipeline = await this.prisma.taskPipeline.findUnique({
      where: { id },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
          include: {
            assignedAgent: {
              select: {
                id: true,
                role: true,
                realUserName: true,
                deskIndex: true,
                status: true,
              },
            },
          },
        },
        logs: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!pipeline) {
      throw new NotFoundException(`Không tìm thấy dây chuyền ${id}`);
    }
    return pipeline;
  }

  async findOnePublic(id: string) {
    const pipeline = await this.prisma.taskPipeline.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        currentStep: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        steps: {
          orderBy: { stepOrder: 'asc' },
          select: {
            id: true,
            pipelineId: true,
            stepOrder: true,
            title: true,
            status: true,
            assignedAgentId: true,
            startedAt: true,
            completedAt: true,
            assignedAgent: {
              select: {
                id: true,
                role: true,
                realUserName: true,
                deskIndex: true,
                status: true,
              },
            },
          },
        },
      },
    });
    if (!pipeline) {
      throw new NotFoundException(`Không tìm thấy dây chuyền ${id}`);
    }
    return this.toPublicPipeline(pipeline);
  }

  private toPublicPipeline(pipeline: {
    id: string;
    title: string;
    currentStep: number;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    steps: Array<{
      id: string;
      pipelineId: string;
      stepOrder: number;
      title: string;
      status: PrismaStepStatus | StepStatus;
      assignedAgentId: string;
      startedAt: Date | null;
      completedAt: Date | null;
      assignedAgent?: {
        id: string;
        role: PrismaAgentRole | AgentRole;
        realUserName: string;
        deskIndex: number;
        status: unknown;
      };
    }>;
  }) {
    return {
      id: pipeline.id,
      title: pipeline.title,
      description: null,
      currentStep: pipeline.currentStep,
      status: pipeline.status,
      createdAt: pipeline.createdAt,
      updatedAt: pipeline.updatedAt,
      steps: pipeline.steps.map((s) => ({
        id: s.id,
        pipelineId: s.pipelineId,
        stepOrder: s.stepOrder,
        title: s.title,
        status: s.status,
        assignedAgentId: s.assignedAgentId,
        startedAt: s.startedAt,
        completedAt: s.completedAt,
        ...(s.assignedAgent ? { assignedAgent: s.assignedAgent } : {}),
      })),
    };
  }

  async listPendingNotifications(agentId?: string) {
    return this.prisma.pendingNotification.findMany({
      where: agentId ? { targetAgentId: agentId } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async listChatHistory(agentId: string, limit = 50, cursor?: string) {
    const where: any = {
      OR: [
        { senderAgentId: agentId },
        { targetAgentId: agentId },
      ],
    };
    if (cursor) {
      where.createdAt = { lt: new Date(cursor) };
    }
    return this.prisma.chatMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      include: {
        senderAgent: { select: { id: true, role: true, realUserName: true } },
        targetAgent: { select: { id: true, role: true, realUserName: true } },
      },
    });
  }

  async listNotificationHistory(agentId: string, limit = 50, cursor?: string) {
    const where: any = { targetAgentId: agentId };
    if (cursor) {
      where.createdAt = { lt: new Date(cursor) };
    }
    return this.prisma.pendingNotification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit + 1,
      include: {
        targetAgent: { select: { id: true, role: true, realUserName: true } },
      },
    });
  }

  async create(input: CreatePipelineInput) {
    const title = (input?.title || '').trim();
    if (!title) {
      throw new BadRequestException('title là bắt buộc');
    }
    if (!Array.isArray(input?.steps) || input.steps.length === 0) {
      throw new BadRequestException('steps phải có ít nhất 1 bước');
    }

    const validRoles = new Set(Object.values(AgentRole));
    for (const s of input.steps) {
      if (!s?.title || !String(s.title).trim()) {
        throw new BadRequestException('Mỗi bước phải có title');
      }
      if (!validRoles.has(s.assignedRole)) {
        throw new BadRequestException(`assignedRole không hợp lệ: ${String(s.assignedRole)}`);
      }
    }

    const agents = await this.prisma.agent.findMany();
    const agentByRole = new Map(agents.map((a) => [a.role as unknown as AgentRole, a]));
    for (const s of input.steps) {
      if (!agentByRole.has(s.assignedRole)) {
        throw new BadRequestException(`Chưa seed agent cho vai trò ${s.assignedRole}`);
      }
    }

    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      const pipeline = await tx.taskPipeline.create({
        data: {
          title,
          description: input.description?.trim() || null,
          currentStep: 1,
          status: 'RUNNING',
          steps: {
            create: input.steps.map((s, idx) => {
              const agent = agentByRole.get(s.assignedRole)!;
              return {
                stepOrder: idx + 1,
                title: String(s.title).trim(),
                status: idx === 0 ? PrismaStepStatus.RUNNING : PrismaStepStatus.PENDING,
                assignedAgentId: agent.id,
                inputPayload:
                  s.inputPayload !== undefined
                    ? (s.inputPayload as Prisma.InputJsonValue)
                    : Prisma.JsonNull,
                startedAt: idx === 0 ? now : null,
              };
            }),
          },
        },
        include: {
          steps: { orderBy: { stepOrder: 'asc' } },
        },
      });

      const firstStep = pipeline.steps[0];
      await tx.stepTransitionLog.create({
        data: {
          pipelineId: pipeline.id,
          stepId: firstStep.id,
          fromStatus: null,
          toStatus: PrismaStepStatus.RUNNING,
          actorAgentId: firstStep.assignedAgentId,
          note: 'Khởi tạo dây chuyền mới',
        },
      });

      const firstAgent = agentByRole.get(input.steps[0].assignedRole)!;
      const notif = await tx.pendingNotification.create({
        data: {
          targetAgentId: firstAgent.id,
          pipelineId: pipeline.id,
          stepId: firstStep.id,
          kind: 'PIPELINE_ASSIGNED',
          message: `📥 Bạn có nhiệm vụ mới: '${firstStep.title}' trong dây chuyền '${pipeline.title}'. Dùng /task để xem, /done khi xong.`,
          payload: (firstStep.inputPayload as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        },
      });

      return { pipeline, notifId: notif.id };
    });

    this.internalEvents.emitNotificationCreated(created.notifId);
    const firstRoleName = AGENT_ROLE_BY_KEY[input.steps[0].assignedRole]?.displayName || input.steps[0].assignedRole;
    this.gateway.broadcastPipelineUpdate({
      pipelineId: created.pipeline.id,
      currentStep: created.pipeline.currentStep,
      status: created.pipeline.status,
    });
    this.gateway.broadcastSystemNotify({
      text: `🚀 Dây chuyền '${created.pipeline.title}' đã khởi tạo — bước 1 giao cho ${firstRoleName}`,
      kind: 'info',
    });

    return this.findOne(created.pipeline.id);
  }

  /**
   * API nội bộ (cho Phần 3/5 hoặc agent báo đã xong): chuyển RUNNING -> AWAITING_HUMAN
   */
  async reportStepDone(
    pipelineId: string,
    stepId: string,
    actor: AuthenticatedMember,
    outputPayload?: unknown,
  ) {
    const { step } = await this.loadAndAuthorizeStep(pipelineId, stepId, actor);

    if (step.status !== PrismaStepStatus.RUNNING) {
      throw new BadRequestException(
        `Chỉ có thể báo xong khi bước ở trạng thái RUNNING (hiện tại: ${step.status})`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.taskStep.update({
        where: { id: step.id },
        data: {
          status: PrismaStepStatus.AWAITING_HUMAN,
          ...(outputPayload !== undefined
            ? { outputPayload: outputPayload as Prisma.InputJsonValue }
            : {}),
        },
      });
      await tx.stepTransitionLog.create({
        data: {
          pipelineId,
          stepId: step.id,
          fromStatus: PrismaStepStatus.RUNNING,
          toStatus: PrismaStepStatus.AWAITING_HUMAN,
          actorAgentId: actor.agentId,
          note: 'Agent báo đã hoàn thành, chờ người thật xác nhận',
        },
      });
    });

    const pipeline = await this.findOne(pipelineId);
    this.gateway.broadcastPipelineUpdate({
      pipelineId,
      currentStep: pipeline.currentStep,
      status: pipeline.status,
    });
    return pipeline;
  }

  /**
   * Người thật phụ trách bước (hoặc Giám đốc) xác nhận hoàn thành -> kích hoạt handoff.
   */
  async completeStep(
    pipelineId: string,
    stepId: string,
    actor: AuthenticatedMember,
    outputPayload?: unknown,
    idempotencyKey?: string,
  ) {
    // Khóa idempotency: bấm hai lần cùng key chỉ tạo một handoff.
    const idem = await this.idempotency.execute(
      `pipeline.complete:${pipelineId}:${stepId}`,
      idempotencyKey,
      actor.agentId,
      async () => this.completeStepInner(pipelineId, stepId, actor, outputPayload),
    );
    if (idem.replayed) {
      return this.findOne(pipelineId);
    }
    return idem.result;
  }

  private async completeStepInner(
    pipelineId: string,
    stepId: string,
    actor: AuthenticatedMember,
    outputPayload?: unknown,
  ) {
    const { pipeline, step } = await this.loadAndAuthorizeStep(pipelineId, stepId, actor);

    if (
      step.status !== PrismaStepStatus.RUNNING &&
      step.status !== PrismaStepStatus.AWAITING_HUMAN
    ) {
      throw new BadRequestException(
        `Không thể hoàn thành bước ở trạng thái ${step.status}`,
      );
    }

    const fromAgent = await this.prisma.agent.findUnique({ where: { id: step.assignedAgentId } });
    const fromRole = (fromAgent?.role as unknown as AgentRole) || AgentRole.CONTENT;
    const fromDisplayName = AGENT_ROLE_BY_KEY[fromRole]?.displayName || fromRole;

    const nextStep = pipeline.steps.find((s) => s.stepOrder === step.stepOrder + 1) || null;
    const toAgent = nextStep
      ? await this.prisma.agent.findUnique({ where: { id: nextStep.assignedAgentId } })
      : null;
    const toRole = toAgent ? (toAgent.role as unknown as AgentRole) : null;
    const toDisplayName = toRole ? AGENT_ROLE_BY_KEY[toRole]?.displayName || toRole : null;

    const resolvedOutput =
      outputPayload !== undefined
        ? (outputPayload as Prisma.InputJsonValue)
        : (step.outputPayload as Prisma.InputJsonValue | null) ?? Prisma.JsonNull;

    const now = new Date();

    const updatedState = await this.prisma.$transaction(async (tx) => {
      // Đảm bảo log luôn ghi nhận bước qua trạng thái AWAITING_HUMAN
      if (step.status === PrismaStepStatus.RUNNING) {
        await tx.stepTransitionLog.create({
          data: {
            pipelineId,
            stepId: step.id,
            fromStatus: PrismaStepStatus.RUNNING,
            toStatus: PrismaStepStatus.AWAITING_HUMAN,
            actorAgentId: actor.agentId,
            note: 'Chuyển sang chờ người xác nhận (auto-step trong complete)',
          },
        });
      }

      await tx.taskStep.update({
        where: { id: step.id },
        data: {
          status: PrismaStepStatus.COMPLETED,
          outputPayload: resolvedOutput,
          rejectReason: null,
          completedAt: now,
        },
      });

      await tx.stepTransitionLog.create({
        data: {
          pipelineId,
          stepId: step.id,
          fromStatus: PrismaStepStatus.AWAITING_HUMAN,
          toStatus: PrismaStepStatus.COMPLETED,
          actorAgentId: actor.agentId,
          note: 'Người thật xác nhận hoàn thành bước',
        },
      });

      if (nextStep && toAgent) {
        const updatedPipe = await tx.taskPipeline.update({
          where: { id: pipelineId },
          data: {
            currentStep: nextStep.stepOrder,
            status: 'RUNNING',
          },
        });

        await tx.taskStep.update({
          where: { id: nextStep.id },
          data: {
            status: PrismaStepStatus.RUNNING,
            inputPayload: resolvedOutput,
            startedAt: now,
          },
        });

        await tx.stepTransitionLog.create({
          data: {
            pipelineId,
            stepId: nextStep.id,
            fromStatus: PrismaStepStatus.PENDING,
            toStatus: PrismaStepStatus.RUNNING,
            actorAgentId: actor.agentId,
            note: `Handoff từ ${fromDisplayName} sang ${toDisplayName}`,
          },
        });

        const inputSummary = this.summarizePayload(resolvedOutput);
        const notif = await tx.pendingNotification.create({
          data: {
            targetAgentId: toAgent.id,
            pipelineId,
            stepId: nextStep.id,
            kind: 'PIPELINE_HANDOFF',
            message: `📥 Bạn có nhiệm vụ mới từ ${fromDisplayName}: ${nextStep.title}. Input: ${inputSummary}. Dùng /task để xem, /done khi xong.`,
            payload: resolvedOutput,
          },
        });

        return { pipelineStatus: updatedPipe.status, currentStep: updatedPipe.currentStep, notifId: notif.id };
      }

      const completedPipe = await tx.taskPipeline.update({
        where: { id: pipelineId },
        data: {
          status: 'COMPLETED',
        },
      });

      const notif = await tx.pendingNotification.create({
        data: {
          targetAgentId: step.assignedAgentId,
          pipelineId,
          stepId: step.id,
          kind: 'PIPELINE_COMPLETED',
          message: `🎉 Dây chuyền '${pipeline.title}' đã hoàn thành`,
          payload: resolvedOutput,
        },
      });

      return { pipelineStatus: completedPipe.status, currentStep: completedPipe.currentStep, notifId: notif.id };
    });

    if (updatedState.notifId) {
      this.internalEvents.emitNotificationCreated(updatedState.notifId);
    }

    // Phát đủ 3 sự kiện qua Gateway Phần 1: pipeline:handoff, pipeline:update, system:notify
    this.gateway.broadcastPipelineHandoff({
      pipelineId,
      fromAgentId: step.assignedAgentId,
      toAgentId: nextStep ? nextStep.assignedAgentId : null,
      from: fromDisplayName,
      to: toDisplayName,
      stepTitle: step.title,
    });

    this.gateway.broadcastPipelineUpdate({
      pipelineId,
      currentStep: updatedState.currentStep,
      status: updatedState.pipelineStatus,
    });

    const notifyText = nextStep
      ? `✅ ${fromDisplayName} đã hoàn thành '${step.title}' — nhiệm vụ chuyển sang ${toDisplayName}`
      : `🎉 Dây chuyền '${pipeline.title}' đã hoàn thành`;

    this.gateway.broadcastSystemNotify({
      text: notifyText,
      kind: nextStep ? 'handoff' : 'success',
    });

    return this.findOne(pipelineId);
  }

  /**
   * Trả bước về AWAITING_HUMAN kèm lý do, KHÔNG xảy ra handoff.
   */
  async rejectStep(
    pipelineId: string,
    stepId: string,
    actor: AuthenticatedMember,
    reason?: string,
  ) {
    const { pipeline, step } = await this.loadAndAuthorizeStep(pipelineId, stepId, actor);

    if (
      step.status !== PrismaStepStatus.RUNNING &&
      step.status !== PrismaStepStatus.AWAITING_HUMAN
    ) {
      throw new BadRequestException(
        `Không thể trả lại bước ở trạng thái ${step.status}`,
      );
    }

    const cleanReason = (reason || '').trim();
    if (!cleanReason) {
      throw new BadRequestException('reason (lý do trả lại) là bắt buộc');
    }

    const notifId = await this.prisma.$transaction(async (tx) => {
      await tx.stepTransitionLog.create({
        data: {
          pipelineId,
          stepId: step.id,
          fromStatus: step.status,
          toStatus: PrismaStepStatus.REJECTED,
          actorAgentId: actor.agentId,
          note: cleanReason,
        },
      });

      await tx.taskStep.update({
        where: { id: step.id },
        data: {
          status: PrismaStepStatus.AWAITING_HUMAN,
          rejectReason: cleanReason,
        },
      });

      await tx.stepTransitionLog.create({
        data: {
          pipelineId,
          stepId: step.id,
          fromStatus: PrismaStepStatus.REJECTED,
          toStatus: PrismaStepStatus.AWAITING_HUMAN,
          actorAgentId: actor.agentId,
          note: `Trả về AWAITING_HUMAN: ${cleanReason}`,
        },
      });

      const notif = await tx.pendingNotification.create({
        data: {
          targetAgentId: step.assignedAgentId,
          pipelineId,
          stepId: step.id,
          kind: 'PIPELINE_REJECTED',
          message: `↩️ Bước '${step.title}' bị trả lại: ${cleanReason}`,
          payload: { reason: cleanReason },
        },
      });
      return notif.id;
    });

    this.internalEvents.emitNotificationCreated(notifId);

    // Chỉ phát pipeline:update + system:notify, KHÔNG phát pipeline:handoff
    this.gateway.broadcastPipelineUpdate({
      pipelineId,
      currentStep: pipeline.currentStep,
      status: pipeline.status,
    });
    this.gateway.broadcastSystemNotify({
      text: `↩️ Bước '${step.title}' bị trả lại chờ xử lý: ${cleanReason}`,
      kind: 'warn',
    });

    return this.findOne(pipelineId);
  }

  private async loadAndAuthorizeStep(
    pipelineId: string,
    stepId: string,
    actor: AuthenticatedMember,
  ) {
    const pipeline = await this.prisma.taskPipeline.findUnique({
      where: { id: pipelineId },
      include: {
        steps: { orderBy: { stepOrder: 'asc' } },
      },
    });
    if (!pipeline) {
      throw new NotFoundException(`Không tìm thấy dây chuyền ${pipelineId}`);
    }

    const step = pipeline.steps.find((s) => s.id === stepId);
    if (!step) {
      throw new NotFoundException(`Không tìm thấy bước ${stepId} trong dây chuyền ${pipelineId}`);
    }

    const isOwner = step.assignedAgentId === actor.agentId;
    const isDirector = actor.role === AgentRole.DIRECTOR;
    if (!isOwner && !isDirector) {
      throw new ForbiddenException(
        'Chỉ agent phụ trách bước này hoặc Giám đốc mới có quyền xác nhận/trả lại bước',
      );
    }

    return { pipeline, step };
  }

  private summarizePayload(payload: unknown): string {
    if (payload === null || payload === undefined) return 'Không có dữ liệu đính kèm';
    if (typeof payload === 'string') return payload.slice(0, 120) || 'Không có dữ liệu đính kèm';
    try {
      const s = JSON.stringify(payload);
      return s.length > 140 ? `${s.slice(0, 137)}...` : s;
    } catch {
      return 'Dữ liệu JSON';
    }
  }
}
