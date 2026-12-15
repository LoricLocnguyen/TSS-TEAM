import { Controller, Get, UseGuards } from '@nestjs/common';
import { DirectorOnlyGuard } from '../admin/admin.guard';
import { HealthService, HealthCheckResult } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  // Public health endpoint (no auth) - minimal info
  @Get()
  async getPublicHealth() {
    const health = await this.healthService.getHealth();
    return {
      status: health.status,
      timestamp: health.timestamp,
      uptime: health.uptime,
    };
  }

  // Detailed health endpoint (director only)
  @Get('detail')
  @UseGuards(DirectorOnlyGuard)
  async getDetailedHealth(): Promise<HealthCheckResult> {
    return this.healthService.getHealth();
  }
}