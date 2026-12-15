import { Controller, Get, Query } from '@nestjs/common';
import { GuestsService } from './guests.service';

@Controller('guests')
export class GuestsController {
  constructor(private readonly guestsService: GuestsService) {}

  @Get('reactions/summary')
  getReactionSummary() {
    return this.guestsService.getReactionSummary();
  }

  @Get('comments')
  listRecentComments(@Query('limit') limit?: string) {
    return this.guestsService.listRecentComments(limit ? Number(limit) : 50);
  }
}
