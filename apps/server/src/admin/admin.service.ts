import { Injectable } from '@nestjs/common';
import { AgentRole, AgentStatus } from '@clb/shared';
import { PrismaService } from '../prisma/prisma.service';
import { IPositionStore, POSITION_STORE } from '../positions/position.store';
import { Inject } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentRole as PrismaAgentRole, AgentStatus as PrismaAgentStatus } from '@prisma/client';

export interface AgentSummary {
  id: string;
  role: AgentRole;
  realUserName: string;
  deskIndex: number;
  status: AgentStatus;
  currentAction: string;
  lastActive: Date;
  position: { x: number; z: number };
  telegramUserId: string | null;
}

interface PipelineSummary {
  id: string;
  title: string;
  description: string | null;
  currentStep: number;
  status: string;
  steps: Array<{
    id: string;
    stepOrder: number;
    title: string;
    status: string;
    assignedAgentId: string;
    assignedAgentRole: string;
    startedAt: Date | null;
    completedAt: Date | null;
  }>;
  createdAt: Date;
  updatedAt: Date;
}

export interface BackupInfo {
  filename: string;
  size: number;
  createdAt: Date;
  recordCounts: Record<string, number>;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(POSITION_STORE) private readonly positionStore: IPositionStore,
    private readonly configService: ConfigService,
  ) {}

  async getAllAgents(): Promise<AgentSummary[]> {
    const agents = await this.prisma.agent.findMany({
      orderBy: { deskIndex: 'asc' },
    });

    const results = [];
    for (const agent of agents) {
      const position = await this.positionStore.ensureDefault(
        agent.id,
        agent.role as unknown as AgentRole,
      );
      results.push({
        ...agent,
        role: agent.role as unknown as AgentRole,
        status: agent.status as unknown as AgentStatus,
        position,
      });
    }
    return results;
  }

  async getAllGuests() {
    const interactions = await this.prisma.guestInteraction.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    // Group by guest session
    const guestMap = new Map<string, {
      session: string;
      firstSeen: Date;
      lastSeen: Date;
      interactionCount: number;
      reactions: Record<string, number>;
      comments: number;
    }>();

    for (const interaction of interactions) {
      let entry = guestMap.get(interaction.guestSession);
      if (!entry) {
        entry = {
          session: interaction.guestSession,
          firstSeen: interaction.createdAt,
          lastSeen: interaction.createdAt,
          interactionCount: 0,
          reactions: {},
          comments: 0,
        };
        guestMap.set(interaction.guestSession, entry);
      }
      entry.interactionCount++;
      if (interaction.reactionType) {
        entry.reactions[interaction.reactionType] = (entry.reactions[interaction.reactionType] || 0) + 1;
      }
      if (interaction.commentContent) {
        entry.comments++;
      }
      if (interaction.createdAt < entry.firstSeen) entry.firstSeen = interaction.createdAt;
      if (interaction.createdAt > entry.lastSeen) entry.lastSeen = interaction.createdAt;
    }

    return Array.from(guestMap.values()).sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
  }

  async updateAgentAssignment(agentRole: AgentRole, newRealUserName: string, newTelegramUserId?: string) {
    const agent = await this.prisma.agent.findUnique({ where: { role: agentRole } });
    if (!agent) {
      throw new Error(`Agent with role ${agentRole} not found`);
    }

    return this.prisma.agent.update({
      where: { id: agent.id },
      data: {
        realUserName: newRealUserName,
        ...(newTelegramUserId !== undefined ? { telegramUserId: newTelegramUserId || null } : {}),
      },
    });
  }

  async regenerateMemberCode(agentRole: AgentRole) {
    const agent = await this.prisma.agent.findUnique({ where: { role: agentRole } });
    if (!agent) {
      throw new Error(`Agent with role ${agentRole} not found`);
    }

    // Delete old code
    await this.prisma.memberCode.deleteMany({ where: { agentId: agent.id } });

    // Generate new 8-char code
    const newCode = this.generateCode();

    const memberCode = await this.prisma.memberCode.create({
      data: {
        code: newCode,
        agentId: agent.id,
      },
    });

    return { code: memberCode.code, agentRole: agent.role };
  }

  private generateCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 8; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  async getCompletedPipelines(limit = 50) {
    return this.prisma.taskPipeline.findMany({
      where: { status: 'COMPLETED' },
      orderBy: { updatedAt: 'desc' },
      take: limit,
      include: {
        steps: {
          include: {
            assignedAgent: { select: { id: true, role: true, realUserName: true } },
          },
          orderBy: { stepOrder: 'asc' },
        },
        logs: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async getSystemStats() {
    const [
      agentCount,
      guestCount,
      pipelineCount,
      pendingNotificationCount,
      chatMessageCount,
      guestInteractionCount,
    ] = await Promise.all([
      this.prisma.agent.count(),
      this.prisma.guestInteraction.groupBy({ by: ['guestSession'] }).then(r => r.length),
      this.prisma.taskPipeline.count(),
      this.prisma.pendingNotification.count({ where: { consumedByWeb: false, consumedByTelegram: false } }),
      this.prisma.chatMessage.count(),
      this.prisma.guestInteraction.count(),
    ]);

    const agentsByStatus = await this.prisma.agent.groupBy({
      by: ['status'],
      _count: true,
    });

    const agentsByRole = await this.prisma.agent.groupBy({
      by: ['role'],
      _count: true,
    });

    return {
      agents: {
        total: agentCount,
        byStatus: agentsByStatus.reduce((acc, s) => ({ ...acc, [s.status]: s._count }), {}),
        byRole: agentsByRole.reduce((acc, s) => ({ ...acc, [s.role]: s._count }), {}),
      },
      guests: {
        uniqueSessions: guestCount,
        totalInteractions: guestInteractionCount,
      },
      pipelines: {
        total: pipelineCount,
      },
      notifications: {
        pending: pendingNotificationCount,
      },
      messages: {
        chat: chatMessageCount,
      },
    };
  }

  // Backup related methods
  async getBackupHistory(): Promise<BackupInfo[]> {
    // Use project backups directory
    const backupDir = this.configService.get<string>('BACKUP_DIR') ||
      '/c/Users/Thamistore/AppData/Roaming/dev.viberia.desktop/projects/AL-AGENT/clb-ai-agent-office/backups';
    const fs = await import('fs/promises');
    const path = await import('path');
    const self = this; // Capture this for nested function

    try {
      const backups: BackupInfo[] = [];

      const resolvedBackupDir = path.resolve(backupDir);

      // Recursively find all .sql.gz files
      async function findBackupFiles(dir: string) {
        const entries = await fs.readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
          const fullPath = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            await findBackupFiles(fullPath);
          } else if (entry.isFile() && entry.name.endsWith('.sql.gz')) {
            const stats = await fs.stat(fullPath);
            // Get relative path from backupDir for filename
            const relPath = path.relative(resolvedBackupDir, fullPath);
            const recordCounts = self.parseRecordCountsFromFilename(entry.name);
            backups.push({
              filename: relPath,
              size: stats.size,
              createdAt: stats.mtime,
              recordCounts,
            });
          }
        }
      }

      await findBackupFiles(resolvedBackupDir);
      return backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    } catch {
      return [];
    }
  }

  private parseRecordCountsFromFilename(filename: string): Record<string, number> {
    // Expected format: clb-backup-YYYYMMDD-HHMMSS-{table1:count,table2:count}.sql.gz
    const match = filename.match(/\{([^}]+)\}/);
    if (!match) return {};

    const counts: Record<string, number> = {};
    match[1].split(',').forEach(pair => {
      const [table, count] = pair.split(':');
      if (table && count) {
        counts[table] = parseInt(count, 10);
      }
    });
    return counts;
  }

  async getLatestBackupInfo(): Promise<BackupInfo | null> {
    const backups = await this.getBackupHistory();
    return backups[0] || null;
  }
}