import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthenticatedMember } from '../auth/member-auth.guard';
import { HarnessDirectorGuard, HarnessMemberGuard } from '../harness/harness.guards';
import { ContentService } from './content.service';

interface RequestWithMember {
  member: AuthenticatedMember;
}

@Controller('content')
@UseGuards(HarnessMemberGuard)
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get('entries')
  listEntries(@Req() req: RequestWithMember, @Query() query: Record<string, any>) {
    return this.content.listEntries(req.member, query);
  }

  @Post('entries')
  createEntry(@Req() req: RequestWithMember, @Body() body: Record<string, any>, @Headers('idempotency-key') _idem?: string) {
    return this.content.createEntry(req.member, body || {});
  }

  @Get('entries/:id')
  getEntry(@Req() req: RequestWithMember, @Param('id') id: string) {
    return this.content.getEntry(req.member, id);
  }

  @Put('entries/:id')
  updateEntry(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.content.updateEntry(req.member, id, body || {});
  }

  @Post('entries/:id/move')
  moveEntry(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.content.moveEntry(req.member, id, body || {});
  }

  @Post('entries/:id/critique')
  critiqueEntry(@Req() req: RequestWithMember, @Param('id') id: string, @Body() body: Record<string, any>) {
    return this.content.critiqueEntry(req.member, id, body || {});
  }

  @Get('calendar')
  calendar(@Req() req: RequestWithMember, @Query() query: Record<string, any>) {
    return this.content.calendar(req.member, query);
  }

  @Get('filters')
  filters(@Req() req: RequestWithMember) {
    void req;
    return this.content.filters();
  }

  @Post('plan/suggest')
  suggestPlan(@Req() req: RequestWithMember, @Body() body: Record<string, any>) {
    return this.content.suggestPlan(req.member, body || {});
  }

  @Post('bulk-approve')
  bulkApprove(@Req() req: RequestWithMember, @Body() body: Record<string, any>) {
    return this.content.bulkApprove(req.member, body || {});
  }

  @Post('alerts/check')
  checkAlerts(@Req() req: RequestWithMember) {
    void req;
    return this.content.checkAndNotify();
  }

  @Post('migrate-legacy')
  @UseGuards(HarnessDirectorGuard)
  migrateLegacy(@Req() req: RequestWithMember) {
    return this.content.migrateLegacy(req.member);
  }
}
