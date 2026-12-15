import { Module, Global } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RedisModule, REDIS_CLIENT } from '../redis/redis.module';
import { NotificationProcessor, MediaProcessor } from './notification.processor';

// Dynamic check for test mode - evaluated at factory execution time, not module load time
const isTestMode = () => process.env.NODE_ENV === 'test' || process.env.SKIP_REDIS === 'true';

@Global()
@Module({
  imports: [
    ConfigModule,
    RedisModule,
    BullModule.forRootAsync({
      imports: [ConfigModule, RedisModule],
      inject: [ConfigService, REDIS_CLIENT],
      useFactory: (configService: ConfigService, redisClient: any) => {
        const url = configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

        if (isTestMode()) {
          return {
            connection: {
              host: 'localhost',
              port: 6379,
              lazyConnect: true,
              maxRetriesPerRequest: 1,
              retryStrategy: () => null, // Disable retries in test mode
            },
          };
        }

        // Use ioredis connection for BullMQ
        return {
          connection: {
            host: new URL(url).hostname || 'localhost',
            port: parseInt(new URL(url).port || '6379', 10),
            password: new URL(url).password || undefined,
            maxRetriesPerRequest: null,
            enableReadyCheck: true,
            lazyConnect: true,
          },
        };
      },
    }),
    // Only register queues in non-test mode to avoid connection attempts
    ...(!isTestMode()
      ? [
          BullModule.registerQueue(
            { name: 'notifications' },
            { name: 'media' },
          ),
        ]
      : []),
  ],
  // Only provide processors in non-test mode
  providers: isTestMode() ? [] : [NotificationProcessor, MediaProcessor],
  // Only export processors in non-test mode
  exports: isTestMode() ? [BullModule] : [BullModule, NotificationProcessor, MediaProcessor],
})
export class JobsModule {}