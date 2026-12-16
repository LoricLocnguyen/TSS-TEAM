import { Injectable } from '@nestjs/common';
import { BudgetScope } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
function monthKey(d = new Date()): string {
  return d.toISOString().slice(0, 7);
}

@Injectable()
export class BudgetService {
  constructor(private readonly prisma: PrismaService) {}

  private costOf(tokensIn: number, tokensOut: number): { costUsd: number; estimated: boolean } {
    const priceRaw = process.env.HARNESS_COST_PER_1K_TOKENS_USD;
    const price = Number(priceRaw);
    if (!priceRaw || !Number.isFinite(price) || price < 0) {
      // Chưa cấu hình đơn giá: chi phí ước tính bằng 0 và đánh dấu estimated.
      return { costUsd: 0, estimated: true };
    }
    const costUsd = ((tokensIn + tokensOut) / 1000) * price;
    return { costUsd: Number(costUsd.toFixed(6)), estimated: false };
  }

  async checkBeforeRun(agentId: string, profile?: { maxCostUsd?: number; maxTokens?: number } | null): Promise<{
    allowed: boolean;
    reason?: string;
    warnings: string[];
  }> {
    const warnings: string[] = [];
    const budgets = await this.prisma.budget.findMany({ where: { enabled: true } });
    const now = new Date();
    const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    for (const b of budgets) {
      let from: Date | null = null;
      let agentFilter: string | undefined;
      let runFilter: string | undefined;
      if (b.scope === BudgetScope.AGENT) {
        if (b.scopeKey !== agentId) continue;
        agentFilter = agentId;
      } else if (b.scope === BudgetScope.RUN) {
        // RUN scope theo runId được kiểm ở recordUsage; bỏ qua ở đây.
        continue;
      } else if (b.scope === BudgetScope.DAY) {
        if (b.scopeKey !== dayKey(now)) continue;
        from = startOfDay;
      } else if (b.scope === BudgetScope.MONTH) {
        if (b.scopeKey !== monthKey(now)) continue;
        from = startOfMonth;
      }

      const where: any = {};
      if (agentFilter) where.agentId = agentFilter;
      if (runFilter) where.runId = runFilter;
      if (from) where.createdAt = { gte: from };
      const rows = await this.prisma.costLedger.findMany({ where });
      const usedTokens = rows.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0);
      const usedCost = rows.reduce((s, r) => s + r.costUsd, 0);

      if (b.limitTokens != null && usedTokens >= b.limitTokens) {
        return { allowed: false, reason: `BUDGET_EXCEEDED_TOKENS:${b.scope}`, warnings };
      }
      if (b.limitCostUsd != null && usedCost >= b.limitCostUsd) {
        return { allowed: false, reason: `BUDGET_EXCEEDED_COST:${b.scope}`, warnings };
      }
      if (b.limitTokens != null && usedTokens >= b.limitTokens * b.alertThreshold) {
        warnings.push(`BUDGET_SOON_TOKENS:${b.scope}`);
      }
      if (b.limitCostUsd != null && usedCost >= b.limitCostUsd * b.alertThreshold) {
        warnings.push(`BUDGET_SOON_COST:${b.scope}`);
      }
    }

    if (profile?.maxCostUsd != null && profile.maxCostUsd < 0) {
      return { allowed: false, reason: 'PROFILE_BUDGET_INVALID', warnings };
    }
    return { allowed: true, warnings };
  }

  /** Tổng hợp trần ngân sách + mức đã dùng cho Admin Console, kèm cảnh báo sắp vượt. */
  async getOverview() {
    const budgets = await this.prisma.budget.findMany({ orderBy: [{ scope: 'asc' }, { scopeKey: 'asc' }] });
    const now = new Date();
    const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const out = [];
    for (const b of budgets) {
      const where: any = {};
      if (b.scope === BudgetScope.AGENT) where.agentId = b.scopeKey;
      else if (b.scope === BudgetScope.RUN) where.runId = b.scopeKey;
      else if (b.scope === BudgetScope.DAY) {
        // scopeKey dạng YYYY-MM-DD (UTC): tính đúng ngày đó; nếu không hợp lệ thì tính hôm nay.
        const start = /^\d{4}-\d{2}-\d{2}$/.test(b.scopeKey)
          ? new Date(`${b.scopeKey}T00:00:00.000Z`)
          : startOfDay;
        const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
        where.createdAt = { gte: start, lt: end };
      } else if (b.scope === BudgetScope.MONTH) {
        const start = /^\d{4}-\d{2}$/.test(b.scopeKey)
          ? new Date(`${b.scopeKey}-01T00:00:00.000Z`)
          : startOfMonth;
        const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
        where.createdAt = { gte: start, lt: end };
      }
      const rows = await this.prisma.costLedger.findMany({ where });
      const usedTokens = rows.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0);
      const usedCostUsd = Number(rows.reduce((s, r) => s + r.costUsd, 0).toFixed(6));
      const estimated = rows.some((r) => r.estimated);
      const tokenPct = b.limitTokens != null && b.limitTokens > 0 ? usedTokens / b.limitTokens : null;
      const costPct = b.limitCostUsd != null && b.limitCostUsd > 0 ? usedCostUsd / b.limitCostUsd : null;
      const maxPct = Math.max(tokenPct ?? 0, costPct ?? 0);
      const exceeded = (b.limitTokens != null && usedTokens >= b.limitTokens) || (b.limitCostUsd != null && usedCostUsd >= b.limitCostUsd);
      const warning = !exceeded && maxPct >= (b.alertThreshold ?? 0.8);
      out.push({
        ...b,
        usedTokens,
        usedCostUsd,
        estimated,
        tokenPct,
        costPct,
        status: !b.enabled ? 'disabled' : exceeded ? 'exceeded' : warning ? 'warning' : 'ok',
      });
    }
    return out;
  }

  async recordUsage(params: {
    runId?: string | null;
    agentId: string;
    model: string | null;
    tokensIn: number;
    tokensOut: number;
    estimatedTokens: boolean;
  }): Promise<{ costUsd: number; estimated: boolean; warnings: string[] }> {
    const { costUsd, estimated } = this.costOf(params.tokensIn, params.tokensOut);
    const isEstimated = params.estimatedTokens || estimated;
    await this.prisma.costLedger.create({
      data: {
        runId: params.runId ?? null,
        agentId: params.agentId,
        model: params.model,
        tokensIn: params.tokensIn,
        tokensOut: params.tokensOut,
        costUsd,
        estimated: isEstimated,
      },
    });

    const warnings: string[] = [];
    const budgets = await this.prisma.budget.findMany({ where: { enabled: true, scope: { in: [BudgetScope.AGENT, BudgetScope.DAY, BudgetScope.MONTH] } } });
    const now = new Date();
    for (const b of budgets) {
      if (b.scope === BudgetScope.AGENT && b.scopeKey !== params.agentId) continue;
      if (b.scope === BudgetScope.DAY && b.scopeKey !== dayKey(now)) continue;
      if (b.scope === BudgetScope.MONTH && b.scopeKey !== monthKey(now)) continue;
      const where: any = {};
      if (b.scope === BudgetScope.AGENT) where.agentId = params.agentId;
      if (b.scope === BudgetScope.DAY) where.createdAt = { gte: new Date(now.getFullYear(), now.getMonth(), now.getDate()) };
      if (b.scope === BudgetScope.MONTH) where.createdAt = { gte: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)) };
      const rows = await this.prisma.costLedger.findMany({ where });
      const tokens = rows.reduce((s, r) => s + r.tokensIn + r.tokensOut, 0);
      const cost = rows.reduce((s, r) => s + r.costUsd, 0);
      if (b.limitTokens != null && tokens >= b.limitTokens * b.alertThreshold) warnings.push(`BUDGET_SOON_TOKENS:${b.scope}`);
      if (b.limitCostUsd != null && cost >= b.limitCostUsd * b.alertThreshold) warnings.push(`BUDGET_SOON_COST:${b.scope}`);
    }
    return { costUsd, estimated: isEstimated, warnings };
  }
}
