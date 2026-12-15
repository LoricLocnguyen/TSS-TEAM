import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AgentsModule } from '../agents/agents.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { PrismaModule } from '../prisma/prisma.module';
import { BridgeController } from './bridge.controller';

@Module({
  imports: [ConfigModule, AgentsModule, RealtimeModule, PrismaModule],
  controllers: [BridgeController],
})
export class BridgeModule {}