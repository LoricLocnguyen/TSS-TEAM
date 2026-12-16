import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { AuthenticatedMember, MemberAuthGuard } from '../auth/member-auth.guard';
import { CreatePipelineInput, PipelinesService } from './pipelines.service';

interface RequestWithMember {
  member: AuthenticatedMember;
}

@Controller('pipelines')
export class PipelinesController {
  constructor(
    private readonly pipelinesService: PipelinesService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  listPipelines(@Headers('authorization') authHeader?: string) {
    const member = this.authService.verifyToken(authHeader);
    return member
      ? this.pipelinesService.findAll()
      : this.pipelinesService.findAllPublic();
  }

  @Get('pending-notifications')
  @UseGuards(MemberAuthGuard)
  listPendingNotifications(@Query('agentId') agentId?: string) {
    return this.pipelinesService.listPendingNotifications(agentId);
  }

  @Get('chat-history')
  @UseGuards(MemberAuthGuard)
  listChatHistory(
    @Req() req: RequestWithMember,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.pipelinesService.listChatHistory(req.member.agentId, limit ? Number(limit) : 50, cursor);
  }

  @Get('notification-history')
  @UseGuards(MemberAuthGuard)
  listNotificationHistory(
    @Req() req: RequestWithMember,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.pipelinesService.listNotificationHistory(req.member.agentId, limit ? Number(limit) : 50, cursor);
  }

  @Get(':id')
  getPipeline(@Param('id') id: string, @Headers('authorization') authHeader?: string) {
    const member = this.authService.verifyToken(authHeader);
    return member
      ? this.pipelinesService.findOne(id)
      : this.pipelinesService.findOnePublic(id);
  }

  @Post()
  @UseGuards(MemberAuthGuard)
  createPipeline(@Body() body: CreatePipelineInput) {
    return this.pipelinesService.create(body);
  }

  @Post(':id/steps/:stepId/report-done')
  @HttpCode(HttpStatus.OK)
  @UseGuards(MemberAuthGuard)
  reportStepDone(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @Req() req: RequestWithMember,
    @Body() body: { outputPayload?: unknown },
  ) {
    return this.pipelinesService.reportStepDone(id, stepId, req.member, body?.outputPayload);
  }

  @Post(':id/steps/:stepId/complete')
  @HttpCode(HttpStatus.OK)
  @UseGuards(MemberAuthGuard)
  completeStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @Req() req: RequestWithMember,
    @Body() body: { outputPayload?: unknown },
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.pipelinesService.completeStep(id, stepId, req.member, body?.outputPayload, idempotencyKey);
  }

  @Post(':id/steps/:stepId/reject')
  @HttpCode(HttpStatus.OK)
  @UseGuards(MemberAuthGuard)
  rejectStep(
    @Param('id') id: string,
    @Param('stepId') stepId: string,
    @Req() req: RequestWithMember,
    @Body() body: { reason?: string },
  ) {
    return this.pipelinesService.rejectStep(id, stepId, req.member, body?.reason);
  }
}
