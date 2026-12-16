import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { AdminService } from '../admin/admin.service';
import { REDIS_CLIENT } from '../redis/redis.module';

export interface HealthCheckResult {
  status: 'healthy' | 'degraded' | 'unhealthy';
  timestamp: string;
  uptime: number;
  memory: {
    used: number;
    total: number;
    percentage: number;
  };
  checks: {
    database: { status: 'up' | 'down'; latencyMs: number; error?: string };
    redis: { status: 'up' | 'down'; latencyMs: number; error?: string };
    telegram: { status: 'up' | 'down'; webhookUrl?: string; error?: string };
    freellm: { status: 'up' | 'down'; latencyMs: number; error?: string };
    backup: { status: 'up' | 'down'; latestBackup?: string; error?: string };
  };
  stats: {
    agents: { total: number; byStatus: Record<string, number> };
    guests: { uniqueSessions: number; totalInteractions: number };
    pipelines: { total: number };
    notifications: { pending: number };
  };
}

@Injectable()
export class HealthService {
  private readonly startTime = Date.now();

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly adminService: AdminService,
    @Optional() @Inject(REDIS_CLIENT) private readonly redisClient: any,
  ) {}

  async getHealth(): Promise<HealthCheckResult> {
    const timestamp = new Date().toISOString();
    const uptime = Date.now() - this.startTime;

    // Memory usage
    const mem = process.memoryUsage();
    const memory = {
      used: Math.round(mem.heapUsed / 1024 / 1024),
      total: Math.round(mem.heapTotal / 1024 / 1024),
      percentage: Math.round((mem.heapUsed / mem.heapTotal) * 100),
    };

    // Run all checks in parallel
    const [dbCheck, redisCheck, telegramCheck, freellmCheck, backupCheck, stats] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
      this.checkTelegram(),
      this.checkFreeLLM(),
      this.checkBackup(),
      this.getStats(),
    ]);

    const checks = {
      database: dbCheck,
      redis: redisCheck,
      telegram: telegramCheck,
      freellm: freellmCheck,
      backup: backupCheck,
    };

    // Database hoặc Redis chết thì không bao giờ báo healthy.
    const downChecks = Object.values(checks).filter((c) => c.status === 'down').length;
    const criticalDown = dbCheck.status === 'down' || redisCheck.status === 'down';
    const status: 'healthy' | 'degraded' | 'unhealthy' = criticalDown
      ? 'unhealthy'
      : downChecks === 0
        ? 'healthy'
        : 'degraded';

    return {
      status,
      timestamp,
      uptime,
      memory,
      checks,
      stats,
    };
  }

  private async checkDatabase(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = Date.now();
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (e) {
      return { status: 'down', latencyMs: Date.now() - start, error: (e as Error).message };
    }
  }

  private async checkRedis(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const start = Date.now();
    if (!this.redisClient) {
      return { status: 'down', latencyMs: Date.now() - start, error: 'Redis client not configured or disabled' };
    }
    try {
      const result = await Promise.race([
        this.redisClient.ping(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
      ]);
      if (result !== 'PONG') {
        return { status: 'down', latencyMs: Date.now() - start, error: 'Unexpected Redis ping response' };
      }
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (e) {
      return { status: 'down', latencyMs: Date.now() - start, error: (e as Error).message };
    }
  }

  private async checkTelegram(): Promise<{ status: 'up' | 'down'; webhookUrl?: string; error?: string }> {
    try {
      const webhookUrl = this.configService.get<string>('TELEGRAM_WEBHOOK_URL');
      if (!webhookUrl) {
        return { status: 'down', error: 'TELEGRAM_WEBHOOK_URL not configured' };
      }

      const response = await fetch(`https://api.telegram.org/bot${this.configService.get<string>('TELEGRAM_BOT_TOKEN')}/getWebhookInfo`, {
        method: 'POST',
      });

      if (!response.ok) {
        return { status: 'down', error: `HTTP ${response.status}` };
      }

      const data = await response.json();
      if (!data.ok) {
        return { status: 'down', error: data.description };
      }

      return {
        status: data.result.url === webhookUrl ? 'up' : 'down',
        webhookUrl: data.result.url,
        error: data.result.url !== webhookUrl ? `Webhook URL mismatch: expected ${webhookUrl}, got ${data.result.url}` : undefined,
      };
    } catch (e) {
      return { status: 'down', error: (e as Error).message };
    }
  }

  private async checkFreeLLM(): Promise<{ status: 'up' | 'down'; latencyMs: number; error?: string }> {
    const baseUrl = this.configService.get<string>('FREELLM_API_BASE') || 'http://127.0.0.1:31415/v1';
    const apiKey = this.configService.get<string>('FREELLM_API_KEY');

    const start = Date.now();
    try {
      const response = await fetch(`${baseUrl}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });

      if (!response.ok) {
        return { status: 'down', latencyMs: Date.now() - start, error: `HTTP ${response.status}` };
      }

      return { status: 'up', latencyMs: Date.now() - start };
    } catch (e) {
      return { status: 'down', latencyMs: Date.now() - start, error: (e as Error).message };
    }
  }

  private async checkBackup(): Promise<{ status: 'up' | 'down'; latestBackup?: string; error?: string }> {
    try {
      const latest = await this.adminService.getLatestBackupInfo();
      if (!latest) {
        return { status: 'down', error: 'No backups found' };
      }

      // Check if backup is recent (within 48 hours)
      const ageHours = (Date.now() - latest.createdAt.getTime()) / (1000 * 60 * 60);
      if (ageHours > 48) {
        return { status: 'down', latestBackup: latest.filename, error: `Latest backup is ${ageHours.toFixed(1)}h old (>48h)` };
      }

      return { status: 'up', latestBackup: latest.filename };
    } catch (e) {
      return { status: 'down', error: (e as Error).message };
    }
  }

  private async getStats() {
    const stats = await this.adminService.getSystemStats();
    return {
      agents: {
        total: stats.agents.total,
        byStatus: stats.agents.byStatus,
      },
      guests: stats.guests,
      pipelines: stats.pipelines,
      notifications: stats.notifications,
    };
  }
}