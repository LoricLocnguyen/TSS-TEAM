import { Global, Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { AuthModule } from '../auth/auth.module';
import { OfficeGateway } from './office.gateway';
import { RedisModule } from '../redis/redis.module';

@Global()
@Module({
  imports: [AuthModule, AgentsModule, RedisModule],
  providers: [OfficeGateway],
  exports: [OfficeGateway],
})
export class RealtimeModule {}
