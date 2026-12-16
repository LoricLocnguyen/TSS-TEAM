import 'reflect-metadata';
process.env.NODE_ENV = 'test';

import { Logger } from '@nestjs/common';
import { resolveJwtSecret } from '../src/common/jwt-config';
import { BridgeController } from '../src/bridge/bridge.controller';
import { HealthService } from '../src/health/health.service';
import { ContentFilesController } from '../src/admin/content-files.controller';

describe('Vòng 0 — vá bảo mật nền', () => {
  describe('JWT secret fail-fast', () => {
    const oldEnv = process.env.NODE_ENV;
    afterAll(() => {
      process.env.NODE_ENV = oldEnv;
    });

    it('production thiếu JWT_SECRET thì từ chối chạy', () => {
      process.env.NODE_ENV = 'production';
      const env = { ...process.env } as NodeJS.ProcessEnv;
      delete env.JWT_SECRET;
      expect(() => resolveJwtSecret(env as NodeJS.ProcessEnv)).toThrow(/Từ chối khởi động/);
    });

    it('production dùng secret yếu/mặc định thì từ chối chạy', () => {
      process.env.NODE_ENV = 'production';
      expect(() => resolveJwtSecret({ JWT_SECRET: 'change-me-in-production' } as NodeJS.ProcessEnv)).toThrow();
      expect(() => resolveJwtSecret({ JWT_SECRET: 'clb-ai-agent-dev-secret-change-in-prod' } as NodeJS.ProcessEnv)).toThrow();
      expect(() => resolveJwtSecret({ JWT_SECRET: 'short' } as NodeJS.ProcessEnv)).toThrow();
    });

    it('production có secret mạnh thì chạy bình thường', () => {
      process.env.NODE_ENV = 'production';
      const strong = 'a'.repeat(40) + '-random-secret';
      expect(resolveJwtSecret({ JWT_SECRET: strong } as NodeJS.ProcessEnv)).toBe(strong);
    });

    it('dev/test dùng mặc định vẫn chạy nhưng có cảnh báo, không áp dụng cho production', () => {
      process.env.NODE_ENV = 'test';
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      const consoleSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      const secret = resolveJwtSecret({} as NodeJS.ProcessEnv);
      expect(secret).toBeTruthy();
      expect(consoleSpy).toHaveBeenCalled();
      warnSpy.mockRestore();
      consoleSpy.mockRestore();
    });
  });

  describe('Bridge: so sánh thời gian hằng + rate limit + không lộ secret', () => {
    function makeController(expectedSecret: string) {
      const prisma = { chatMessage: { create: jest.fn(async ({ data }: any) => ({ id: 'msg-1', ...data, createdAt: new Date() })) } };
      const agents = { findByRole: jest.fn(async () => ({ id: 'agent-content', role: 'CONTENT', realUserName: 'Content' })) };
      const gateway = { broadcastChatMessage: jest.fn(), broadcastAgentAction: jest.fn() };
      const audit = { log: jest.fn(async () => undefined) };
      const config = { get: jest.fn((k: string) => (k === 'BRIDGE_SECRET' ? expectedSecret : undefined)) };
      const controller = new BridgeController(config as any, agents as any, gateway as any, prisma as any, audit as any);
      return { controller, audit };
    }
    function makeRes() {
      const res: any = { statusCode: 200, body: null };
      res.status = jest.fn((code: number) => { res.statusCode = code; return res; });
      res.json = jest.fn((body: any) => { res.body = body; return res; });
      return res;
    }

    it('sai secret bị chặn 401, đúng secret mới nhận; audit không ghi secret', async () => {
      const secret = 'bridge-secret-that-must-not-leak';
      const { controller, audit } = makeController(secret);
      const req: any = { ip: '127.0.0.1', headers: {} };

      const badRes = makeRes();
      await controller.say({ agentCode: 'CONTENT', text: 'hi' }, 'wrong-secret', req, badRes);
      expect(badRes.statusCode).toBe(401);
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain(secret);
      expect(JSON.stringify(audit.log.mock.calls)).not.toContain('wrong-secret');

      const okRes = makeRes();
      await controller.say({ agentCode: 'CONTENT', text: 'hi' }, secret, req, okRes);
      expect(okRes.statusCode).toBe(200);
      expect(okRes.body.ok).toBe(true);
    });

    it('vượt rate limit bị chặn 429', async () => {
      process.env.BRIDGE_RATE_LIMIT_PER_MIN = '2';
      const secret = 'bridge-secret-rate';
      const { controller } = makeController(secret);
      for (let i = 0; i < 2; i += 1) {
        const res = makeRes();
        await controller.say({ agentCode: 'CONTENT', text: 'hi' }, secret, { ip: '10.0.0.9', headers: {} } as any, res);
        expect(res.statusCode).toBe(200);
      }
      const third = makeRes();
      await controller.say({ agentCode: 'CONTENT', text: 'hi' }, secret, { ip: '10.0.0.9', headers: {} } as any, third);
      expect(third.statusCode).toBe(429);
      delete process.env.BRIDGE_RATE_LIMIT_PER_MIN;
    });
  });

  describe('Health: Redis chết không được báo healthy', () => {
    it('Redis ping lỗi => checks.redis down và status unhealthy', async () => {
      const prisma = { $queryRaw: jest.fn(async () => [{ '?column?': 1 }]) };
      const config = { get: jest.fn(() => undefined) };
      const admin = {
        getLatestBackupInfo: jest.fn(async () => null),
        getSystemStats: jest.fn(async () => ({
          agents: { total: 11, byStatus: {} }, guests: { uniqueSessions: 0, totalInteractions: 0 }, pipelines: { total: 0 }, notifications: { pending: 0 }, messages: { chat: 0 },
        })),
      };
      const redis = { ping: jest.fn(async () => { throw new Error('ECONNREFUSED'); }) };
      const health = new HealthService(prisma as any, config as any, admin as any, redis as any);
      const result = await health.getHealth();
      expect(result.checks.redis.status).toBe('down');
      expect(result.status).toBe('unhealthy');
    });

    it('Redis PONG và database up thì checks.redis up, không bị unhealthy vì Redis', async () => {
      const prisma = { $queryRaw: jest.fn(async () => [{ '?column?': 1 }]) };
      const config = { get: jest.fn(() => undefined) };
      const admin = {
        getLatestBackupInfo: jest.fn(async () => null),
        getSystemStats: jest.fn(async () => ({
          agents: { total: 11, byStatus: {} }, guests: { uniqueSessions: 0, totalInteractions: 0 }, pipelines: { total: 0 }, notifications: { pending: 0 }, messages: { chat: 0 },
        })),
      };
      const redis = { ping: jest.fn(async () => 'PONG') };
      const health = new HealthService(prisma as any, config as any, admin as any, redis as any);
      const result = await health.getHealth();
      expect(result.checks.redis.status).toBe('up');
      expect(result.status).not.toBe('unhealthy');
    });
  });

  describe('ContentFiles: ghi audit khi đọc/ghi', () => {
    it('đọc knowledge.md và ghi knowledge.md đều tạo audit', async () => {
      const service = {
        getFilePath: jest.fn((k: string) => k),
        read: jest.fn(async () => ({ name: 'knowledge.md', content: 'nội dung mẫu', updatedAt: new Date().toISOString(), size: 10 })),
        readBuffer: jest.fn(async () => ({ filename: 'knowledge.md', buffer: Buffer.from('abc') })),
        writeKnowledge: jest.fn(async (content: string) => ({ name: 'knowledge.md', content, updatedAt: new Date().toISOString(), size: content.length, backup: 'knowledge-bak.md' })),
      };
      const audit = { log: jest.fn(async () => undefined) };
      const controller = new ContentFilesController(service as any, audit as any);
      const req: any = { member: { agentId: 'agent-director', role: 'DIRECTOR' } };

      await controller.read('knowledge', req);
      expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'content_file.read', targetId: 'knowledge', actorId: 'agent-director' }));

      await controller.updateKnowledge({ content: 'nội dung mới' }, req);
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'content_file.write',
          targetId: 'knowledge',
          metadata: expect.objectContaining({ backup: 'knowledge-bak.md' }),
        }),
      );
      const serialized = JSON.stringify(audit.log.mock.calls);
      expect(serialized).not.toContain('nội dung mới'); // không ghi toàn bộ nội dung vào audit
    });
  });
});
