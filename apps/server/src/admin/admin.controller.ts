import {
  Body,
  Controller,
  Get,
  Post,
  Param,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  Optional,
} from '@nestjs/common';
import { AgentRole } from '@clb/shared';
import { DirectorOnlyGuard } from './admin.guard';
import { AdminService } from './admin.service';
import { AgentSummary, BackupInfo } from './admin.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

interface UpdateAgentDto {
  realUserName: string;
  telegramUserId?: string | null;
}

@Controller('admin')
@UseGuards(DirectorOnlyGuard)
export class AdminController {
  constructor(
    private readonly adminService: AdminService,
    @Optional() @InjectQueue('notifications') private readonly notificationsQueue: Queue | undefined,
    @Optional() @InjectQueue('media') private readonly mediaQueue: Queue | undefined,
  ) {}

  @Get('agents')
  async getAllAgents(): Promise<AgentSummary[]> {
    return this.adminService.getAllAgents();
  }

  @Get('guests')
  async getAllGuests() {
    return this.adminService.getAllGuests();
  }

  @Get('stats')
  async getSystemStats() {
    return this.adminService.getSystemStats();
  }

  @Get('pipelines/completed')
  async getCompletedPipelines() {
    return this.adminService.getCompletedPipelines();
  }

  @Post('agents/:role/assign')
  @HttpCode(HttpStatus.OK)
  async updateAgentAssignment(
    @Param('role') role: string,
    @Body() body: UpdateAgentDto,
  ) {
    const agentRole = role.toUpperCase() as AgentRole;
    return this.adminService.updateAgentAssignment(agentRole, body.realUserName, body.telegramUserId ?? undefined);
  }

  @Post('agents/:role/regenerate-code')
  @HttpCode(HttpStatus.OK)
  async regenerateMemberCode(@Param('role') role: string, @Req() req: any) {
    const agentRole = role.toUpperCase() as AgentRole;
    return this.adminService.regenerateMemberCode(agentRole, req.member);
  }

  @Post('member-codes/rotate-all')
  @HttpCode(HttpStatus.OK)
  async rotateAllMemberCodes(@Req() req: any) {
    return this.adminService.rotateAllMemberCodes(req.member);
  }

  // Backup endpoints
  @Get('backups')
  async getBackupHistory(): Promise<BackupInfo[]> {
    return this.adminService.getBackupHistory();
  }

  @Get('backups/latest')
  async getLatestBackup(): Promise<BackupInfo | null> {
    return this.adminService.getLatestBackupInfo();
  }

  // Test BullMQ queues - only available when queues are registered (non-test mode)
  @Post('test/notifications')
  @HttpCode(HttpStatus.OK)
  async testNotificationsQueue(@Body() body: { type: string; targetAgentId: string; message: string; payload?: Record<string, unknown> }) {
    if (!this.notificationsQueue) {
      return { status: 'skipped', reason: 'Queue not available in test mode' };
    }
    const job = await this.notificationsQueue.add('test-notification', {
      type: body.type || 'pipeline_assigned',
      targetAgentId: body.targetAgentId || 'agent-content',
      message: body.message || 'Test notification from admin',
      payload: body.payload || { test: true },
    });
    return { jobId: job.id, status: 'added' };
  }

  @Post('test/media')
  @HttpCode(HttpStatus.OK)
  async testMediaQueue(@Body() body: { type: string; url: string; options?: Record<string, unknown> }) {
    if (!this.mediaQueue) {
      return { status: 'skipped', reason: 'Queue not available in test mode' };
    }
    const job = await this.mediaQueue.add('test-media', {
      type: body.type || 'image_generation',
      url: body.url || 'https://example.com/test.jpg',
      options: body.options || { test: true },
    });
    return { jobId: job.id, status: 'added' };
  }
}