import { Module } from '@nestjs/common';
import { AdminModule } from './admin/admin.module';
import { ContentFilesModule } from './admin/content-files.module';
import { AgentsModule } from './agents/agents.module';
import { AuthModule } from './auth/auth.module';
import { BridgeModule } from './bridge/bridge.module';
import { EventsModule } from './events/events.module';
import { CommonModule } from './common/common.module';
import { GuestsModule } from './guests/guests.module';
import { HealthModule } from './health/health.module';
import { HarnessModule } from './harness/harness.module';
import { ContentModule } from './content/content.module';
import { JobsModule } from './jobs/jobs.module';
import { PipelinesModule } from './pipelines/pipelines.module';
import { PositionsModule } from './positions/positions.module';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { RealtimeModule } from './realtime/realtime.module';
import { TelegramModule } from './telegram/telegram.module';

@Module({
  imports: [
    CommonModule,
    EventsModule,
    PrismaModule,
    PositionsModule,
    AuthModule,
    AgentsModule,
    GuestsModule,
    RealtimeModule,
    PipelinesModule,
    TelegramModule,
    BridgeModule,
    AdminModule,
    ContentFilesModule,
    HealthModule,
    RedisModule,
    JobsModule,
    HarnessModule,
    ContentModule,
  ],
})
export class AppModule {}
