import { Inject, Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { AgentStatus as PrismaAgentStatus } from '@prisma/client';
import { AgentRole, AgentStatus } from '@clb/shared';
import { PrismaService } from '../prisma/prisma.service';
import { IPositionStore, POSITION_STORE } from '../positions/position.store';

@Injectable()
export class AgentsService extends EventEmitter {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(POSITION_STORE) private readonly positionStore: IPositionStore,
  ) {
    super();
  }

  // Map to track pending offline timers per agent
  private readonly pendingOfflineTimers = new Map<string, NodeJS.Timeout>();

  private scheduleOfflineMark(agentId: string): void {
    // Clear any existing timer for this agent
    this.cancelOfflineMark(agentId);
    // Schedule offline marking with 3-second grace period
    const timer = setTimeout(() => {
      this.pendingOfflineTimers.delete(agentId);
      this.executeOfflineMark(agentId);
    }, 3000);
    this.pendingOfflineTimers.set(agentId, timer);
  }

  private cancelOfflineMark(agentId: string): void {
    const timer = this.pendingOfflineTimers.get(agentId);
    if (timer) {
      clearTimeout(timer);
      this.pendingOfflineTimers.delete(agentId);
    }
  }

  private async executeOfflineMark(agentId: string): Promise<void> {
    const updated = await this.prisma.agent.update({
      where: { id: agentId },
      data: {
        status: PrismaAgentStatus.OFFLINE,
        currentAction: 'Thành viên đã ngoại tuyến',
        lastActive: new Date(),
      },
    });
    const position = await this.positionStore.ensureDefault(
      updated.id,
      updated.role as unknown as AgentRole,
    );
    // Emit event for gateway to broadcast
    this.emit('agent.offline', { ...updated, position });
  }

  async findAll() {
    const agents = await this.prisma.agent.findMany({
      orderBy: { deskIndex: 'asc' },
    });

    const results = [];
    for (const agent of agents) {
      const position = await this.positionStore.ensureDefault(
        agent.id,
        agent.role as unknown as AgentRole,
      );
      results.push({ ...agent, position });
    }
    return results;
  }

  async findById(agentId: string) {
    const agent = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!agent) return null;
    const position = await this.positionStore.ensureDefault(
      agent.id,
      agent.role as unknown as AgentRole,
    );
    return { ...agent, position };
  }

  async updateStatus(agentId: string, status: AgentStatus, currentAction?: string) {
    return this.prisma.agent.update({
      where: { id: agentId },
      data: {
        status: status as unknown as PrismaAgentStatus,
        ...(currentAction !== undefined ? { currentAction } : {}),
        lastActive: new Date(),
      },
    });
  }

  async touchAction(agentId: string, currentAction: string) {
    return this.prisma.agent.update({
      where: { id: agentId },
      data: {
        currentAction,
        lastActive: new Date(),
      },
    });
  }

  async markOnlinePresence(agentId: string) {
    // Cancel any pending offline mark when agent comes back online
    this.cancelOfflineMark(agentId);

    const existing = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!existing) return null;

    // Preserve current status if not OFFLINE (race condition protection)
    const nextStatus =
      existing.status === PrismaAgentStatus.OFFLINE
        ? PrismaAgentStatus.IDLE
        : existing.status;
    const nextAction =
      existing.status === PrismaAgentStatus.OFFLINE
        ? 'Đã kết nối, sẵn sàng nhận lệnh'
        : existing.currentAction;

    const updated = await this.prisma.agent.update({
      where: { id: agentId },
      data: {
        status: nextStatus,
        currentAction: nextAction,
        lastActive: new Date(),
      },
    });
    const position = await this.positionStore.ensureDefault(
      updated.id,
      updated.role as unknown as AgentRole,
    );
    return { ...updated, position };
  }

  async markOfflinePresence(agentId: string) {
    // Instead of immediate offline, schedule with grace period
    this.scheduleOfflineMark(agentId);

    const existing = await this.prisma.agent.findUnique({ where: { id: agentId } });
    if (!existing) return null;
    const position = await this.positionStore.ensureDefault(
      existing.id,
      existing.role as unknown as AgentRole,
    );
    return { ...existing, position };
  }

  async findByRole(role: string): Promise<{
    id: string;
    role: string;
    realUserName: string;
    position: any;
  } | null> {
    const agent = await this.prisma.agent.findUnique({ where: { role: role as any } });
    if (!agent) return null;
    const position = await this.positionStore.ensureDefault(agent.id, agent.role as any);
    return { ...agent, position };
  }
}
