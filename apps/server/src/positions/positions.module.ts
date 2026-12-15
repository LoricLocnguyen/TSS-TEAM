import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { InMemoryPositionStore, POSITION_STORE } from './position.store';
import { RedisPositionStore } from './redis-position.store';
import { REDIS_CLIENT } from '../redis/redis.module';

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    InMemoryPositionStore,
    {
      provide: POSITION_STORE,
      useFactory: async (configService: ConfigService, redisClient: any) => {
        const redisUrl = configService.get<string>('REDIS_URL');
        if (redisUrl && redisClient?.isOpen) {
          console.log('[PositionsModule] Using RedisPositionStore');
          return new RedisPositionStore(redisClient);
        }
        console.log('[PositionsModule] Using InMemoryPositionStore (Redis not available)');
        return new InMemoryPositionStore();
      },
      inject: [ConfigService, { token: REDIS_CLIENT, optional: true }],
    },
  ],
  exports: [POSITION_STORE],
})
export class PositionsModule {}
