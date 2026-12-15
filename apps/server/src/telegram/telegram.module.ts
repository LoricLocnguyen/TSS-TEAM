import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { PipelinesModule } from '../pipelines/pipelines.module';
import { TelegramController } from './telegram.controller';
import { TelegramService } from './telegram.service';

@Module({
  imports: [AgentsModule, PipelinesModule],
  controllers: [TelegramController],
  providers: [TelegramService],
  exports: [TelegramService],
})
export class TelegramModule {}
