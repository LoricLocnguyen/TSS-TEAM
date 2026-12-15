import { Injectable } from '@nestjs/common';
import { ReactionType } from '@clb/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface AgentReactionSummary {
  HEART: number;
  CLAP: number;
  COFFEE: number;
  FIRE: number;
  total: number;
}

export interface GuestReactionSummaryResponse {
  byAgentId: Record<string, AgentReactionSummary>;
  totalReactions: number;
  asOf: string;
}

export interface GuestCommentHistoryItem {
  id: string;
  guestName: string;
  content: string;
  createdAt: string;
}

function emptySummary(): AgentReactionSummary {
  return {
    [ReactionType.HEART]: 0,
    [ReactionType.CLAP]: 0,
    [ReactionType.COFFEE]: 0,
    [ReactionType.FIRE]: 0,
    total: 0,
  };
}

@Injectable()
export class GuestsService {
  constructor(private readonly prisma: PrismaService) {}

  async getReactionSummary(): Promise<GuestReactionSummaryResponse> {
    const grouped = await this.prisma.guestInteraction.groupBy({
      by: ['targetAgentId', 'reactionType'],
      where: {
        reactionType: { not: null },
        targetAgentId: { not: null },
      },
      _count: {
        _all: true,
      },
    });

    const byAgentId: Record<string, AgentReactionSummary> = {};
    let totalReactions = 0;

    for (const row of grouped) {
      const agentId = row.targetAgentId;
      const rType = row.reactionType as unknown as ReactionType | null;
      if (!agentId || !rType || !(rType in ReactionType)) continue;

      const count = row._count._all;
      if (!byAgentId[agentId]) {
        byAgentId[agentId] = emptySummary();
      }
      byAgentId[agentId][rType] += count;
      byAgentId[agentId].total += count;
      totalReactions += count;
    }

    return {
      byAgentId,
      totalReactions,
      asOf: new Date().toISOString(),
    };
  }

  async listRecentComments(limit = 50): Promise<GuestCommentHistoryItem[]> {
    const safeLimit = Math.min(Math.max(Math.floor(Number(limit) || 50), 1), 100);
    const rows = await this.prisma.guestInteraction.findMany({
      where: {
        commentContent: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        guestName: true,
        commentContent: true,
        createdAt: true,
      },
    });

    return rows
      .filter((r) => typeof r.commentContent === 'string' && r.commentContent.length > 0)
      .map((r) => ({
        id: r.id,
        guestName: r.guestName || 'Khách tham quan',
        content: r.commentContent!,
        createdAt: r.createdAt.toISOString(),
      }));
  }
}
