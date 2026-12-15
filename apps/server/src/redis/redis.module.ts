import { Module, Global } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createClient, RedisClientType } from 'redis';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');
export const REDIS_PUB_CLIENT = Symbol('REDIS_PUB_CLIENT');
export const REDIS_SUB_CLIENT = Symbol('REDIS_SUB_CLIENT');

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_CLIENT,
      useFactory: async (configService: ConfigService) => {
        const url = configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

        // Check if Redis is available via environment variable or skip entirely in test
        if (process.env.NODE_ENV === 'test' || process.env.SKIP_REDIS === 'true') {
          console.log('[Redis] Skipping connection (test mode)');
          return null as any;
        }

        const client = createClient({ url });

        client.on('error', (err: Error) => {
          console.error('[Redis] Client error:', err.message);
        });

        client.on('connect', () => {
          console.log('[Redis] Connected');
        });

        client.on('ready', () => {
          console.log('[Redis] Ready');
        });

        client.on('reconnecting', () => {
          console.log('[Redis] Reconnecting...');
        });

        // Set connection timeout to fail fast (2 seconds)
        const connectPromise = client.connect();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Redis connection timeout after 2s')), 2000)
        );

        try {
          await Promise.race([connectPromise, timeoutPromise]);
        } catch (err) {
          console.error('[Redis] Failed to connect:', err instanceof Error ? err.message : 'Unknown error');
          // Return null for testing when Redis is unavailable
          return null as any;
        }

        return client;
      },
      inject: [ConfigService],
    },
    {
      provide: REDIS_PUB_CLIENT,
      useFactory: async (configService: ConfigService) => {
        const url = configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

        if (process.env.NODE_ENV === 'test' || process.env.SKIP_REDIS === 'true') {
          return null as any;
        }

        const client = createClient({ url });
        client.on('error', (err: Error) => {
          console.error('[Redis Pub] Client error:', err.message);
        });

        const connectPromise = client.connect();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Redis Pub connection timeout after 2s')), 2000)
        );

        try {
          await Promise.race([connectPromise, timeoutPromise]);
        } catch (err) {
          console.error('[Redis Pub] Failed to connect:', err instanceof Error ? err.message : 'Unknown error');
          return null as any;
        }

        return client;
      },
      inject: [ConfigService],
    },
    {
      provide: REDIS_SUB_CLIENT,
      useFactory: async (configService: ConfigService) => {
        const url = configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

        if (process.env.NODE_ENV === 'test' || process.env.SKIP_REDIS === 'true') {
          return null as any;
        }

        const client = createClient({ url });
        client.on('error', (err: Error) => {
          console.error('[Redis Sub] Client error:', err.message);
        });

        const connectPromise = client.connect();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Redis Sub connection timeout after 2s')), 2000)
        );

        try {
          await Promise.race([connectPromise, timeoutPromise]);
        } catch (err) {
          console.error('[Redis Sub] Failed to connect:', err instanceof Error ? err.message : 'Unknown error');
          return null as any;
        }

        return client;
      },
      inject: [ConfigService],
    },
  ],
  exports: [REDIS_CLIENT, REDIS_PUB_CLIENT, REDIS_SUB_CLIENT],
})
export class RedisModule {}