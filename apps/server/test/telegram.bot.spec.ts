import 'reflect-metadata';
// Set test environment BEFORE any module imports
process.env.NODE_ENV = 'test';
process.env.SKIP_REDIS = 'true';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import {
  AGENT_ROLE_LIST,
  AgentStatus,
  DEFAULT_AVATAR_MODEL,
  SOCKET_EVENTS,
  StepStatus,
} from '@clb/shared';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { TelegramService } from '../src/telegram/telegram.service';

function createTelegramTestPrismaMock() {
  const agents = AGENT_ROLE_LIST.map((m) => ({
    id: `agent-${m.role.toLowerCase()}`,
    role: m.role,
    realUserName: m.defaultMemberPlaceholder,
    telegramUserId: null as string | null,
    avatarModel: DEFAULT_AVATAR_MODEL,
    deskIndex: m.deskIndex,
    status: AgentStatus.OFFLINE,
    currentAction: 'Ngồi chờ thành viên kết nối',
    lastActive: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  }));

  const memberCodes = AGENT_ROLE_LIST.map((m) => ({
    id: `mc-${m.role.toLowerCase()}`,
    code: 'TEST-' + m.role.replace(/_/g, '-'),
    agentId: `agent-${m.role.toLowerCase()}`,
  }));

  const contentAgent = agents.find((a) => a.role === 'CONTENT')!;
  const videoAgent = agents.find((a) => a.role === 'VIDEO_AUTO')!;

  const pipelines = [
    {
      id: 'pipe-tiktok-1',
      title: 'Sản xuất video TikTok',
      description: 'Pipeline mẫu',
      currentStep: 1,
      status: 'RUNNING',
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const steps = [
    {
      id: 'step-1',
      pipelineId: 'pipe-tiktok-1',
      stepOrder: 1,
      title: 'Viết kịch bản',
      status: StepStatus.RUNNING,
      assignedAgentId: contentAgent.id,
      inputPayload: { topic: 'Giới thiệu CLB' },
      outputPayload: null as unknown,
      rejectReason: null as string | null,
      startedAt: new Date(),
      completedAt: null as Date | null,
    },
    {
      id: 'step-2',
      pipelineId: 'pipe-tiktok-1',
      stepOrder: 2,
      title: 'Dựng video',
      status: StepStatus.PENDING,
      assignedAgentId: videoAgent.id,
      inputPayload: null as unknown,
      outputPayload: null as unknown,
      rejectReason: null as string | null,
      startedAt: null as Date | null,
      completedAt: null as Date | null,
    },
  ];

  const stepTransitionLogs: Array<Record<string, unknown>> = [];
  const pendingNotifications: Array<{
    id: string;
    targetAgentId: string;
    pipelineId: string;
    stepId: string | null;
    kind: string;
    message: string;
    payload: unknown;
    consumedByTelegram: boolean;
    consumedByWeb: boolean;
    createdAt: Date;
  }> = [];
  const chatMessages: Array<Record<string, unknown>> = [];

  const models = {
    agent: {
      findMany: jest.fn(async ({ where }: { where?: { telegramUserId?: { not: null }; id?: { not: string } } } = {}) => {
        return agents.filter((a) => {
          if (where?.telegramUserId?.not === null && a.telegramUserId === null) return false;
          if (where?.id?.not && a.id === where.id.not) return false;
          return true;
        });
      }),
      findUnique: jest.fn(async ({ where }: { where: { id?: string; role?: string; telegramUserId?: string } }) => {
        if (where.id) return agents.find((a) => a.id === where.id) || null;
        if (where.role) return agents.find((a) => a.role === where.role) || null;
        if (where.telegramUserId !== undefined) {
          return agents.find((a) => a.telegramUserId === where.telegramUserId) || null;
        }
        return null;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const a = agents.find((x) => x.id === where.id);
        if (!a) throw new Error('Agent not found');
        Object.assign(a, data);
        return { ...a };
      }),
    },
    memberCode: {
      findUnique: jest.fn(async ({ where, include }: { where: { code: string }; include?: { agent?: boolean } }) => {
        const mc = memberCodes.find((c) => c.code === where.code);
        if (!mc) return null;
        return include?.agent ? { ...mc, agent: agents.find((a) => a.id === mc.agentId) } : mc;
      }),
    },
    taskPipeline: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const p = pipelines.find((x) => x.id === where.id);
        if (!p) return null;
        return {
          ...p,
          steps: steps
            .filter((s) => s.pipelineId === p.id)
            .sort((a, b) => a.stepOrder - b.stepOrder)
            .map((s) => ({ ...s, assignedAgent: agents.find((a) => a.id === s.assignedAgentId) })),
          logs: stepTransitionLogs.filter((l) => l.pipelineId === p.id),
        };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const p = pipelines.find((x) => x.id === where.id)!;
        Object.assign(p, data);
        return { ...p };
      }),
    },
    taskStep: {
      findFirst: jest.fn(async ({ where }: { where: { assignedAgentId: string; status: { in: string[] } } }) => {
        const match = steps.find(
          (s) =>
            s.assignedAgentId === where.assignedAgentId &&
            where.status.in.includes(s.status) &&
            pipelines.find((p) => p.id === s.pipelineId)?.status === 'RUNNING',
        );
        if (!match) return null;
        return { ...match, pipeline: pipelines.find((p) => p.id === match.pipelineId)! };
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const s = steps.find((x) => x.id === where.id)!;
        Object.assign(s, data);
        return { ...s };
      }),
    },
    stepTransitionLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `log-${stepTransitionLogs.length + 1}`, ...data, createdAt: new Date() };
        stepTransitionLogs.push(row);
        return row;
      }),
    },
    pendingNotification: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `pn-${pendingNotifications.length + 1}`,
          targetAgentId: String(data.targetAgentId),
          pipelineId: String(data.pipelineId),
          stepId: (data.stepId as string) || null,
          kind: String(data.kind),
          message: String(data.message),
          payload: data.payload ?? null,
          consumedByTelegram: false,
          consumedByWeb: false,
          createdAt: new Date(),
        };
        pendingNotifications.push(row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = pendingNotifications.find((n) => n.id === where.id);
        if (!row) return null;
        return { ...row, targetAgent: agents.find((a) => a.id === row.targetAgentId) || null };
      }),
      findMany: jest.fn(async ({ where }: { where?: { consumedByTelegram?: boolean } } = {}) => {
        return pendingNotifications.filter((n) =>
          where?.consumedByTelegram !== undefined ? n.consumedByTelegram === where.consumedByTelegram : true,
        );
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = pendingNotifications.find((n) => n.id === where.id)!;
        Object.assign(row, data);
        return { ...row };
      }),
    },
    chatMessage: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `chat-${chatMessages.length + 1}`, ...data, createdAt: new Date() };
        chatMessages.push(row);
        return row;
      }),
    },
  };

  const mock = {
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
    $transaction: jest.fn(async (cb: (tx: typeof models) => Promise<unknown>) => cb(models)),
    ...models,
    __store: { agents, steps, chatMessages, pendingNotifications },
  };

  return mock;
}

describe('Telegram Bot (Phần 3) — GrammY Webhook + Lệnh + Thông báo đẩy', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prismaMock: ReturnType<typeof createTelegramTestPrismaMock>;
  let telegramService: TelegramService;
  const sentMessages: Array<{ chatId: string; text: string }> = [];
  let updateCounter = 100;
  let guestSocket: Socket;

  function makeUpdate(userId: number, text: string) {
    updateCounter++;
    return {
      update_id: updateCounter,
      message: {
        message_id: updateCounter,
        date: Math.floor(Date.now() / 1000),
        chat: { id: userId, type: 'private' },
        from: { id: userId, is_bot: false, first_name: `User${userId}` },
        text,
        ...(text.startsWith('/')
          ? { entities: [{ offset: 0, length: text.split(' ')[0].length, type: 'bot_command' }] }
          : {}),
      },
    };
  }

  function sendWebhook(userId: number, text: string, secret = 'test-tg-secret') {
    return request(app.getHttpServer())
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', secret)
      .send(makeUpdate(userId, text));
  }

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-tg-secret';
    process.env.TELEGRAM_BOT_TOKEN = '';
    prismaMock = createTelegramTestPrismaMock();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);

    const address = app.getHttpServer().address();
    const port = typeof address === 'string' ? 3001 : address.port;
    baseUrl = `http://127.0.0.1:${port}`;

    telegramService = app.get(TelegramService);
    telegramService.setOutboundSpy((chatId, text) => {
      sentMessages.push({ chatId, text });
    });

    guestSocket = await new Promise<Socket>((resolve, reject) => {
      const s = io(baseUrl, { transports: ['websocket'], forceNew: true });
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  });

  afterAll(async () => {
    if (guestSocket?.connected) guestSocket.disconnect();
    await app.close();
  });

  it('rejects webhook calls with wrong secret token (401)', async () => {
    await sendWebhook(90001, '/status', 'wrong-secret').expect(401);
  });

  it('guides unlinked user to /start when typing /status', async () => {
    sentMessages.length = 0;
    await sendWebhook(90001, '/status').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('/start'))).toBe(true);
  });

  it('links Telegram accounts via /start + member code, handles invalid code & overwrite', async () => {
    sentMessages.length = 0;
    await sendWebhook(90001, '/start').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('mã gắn kết'))).toBe(true);

    // Invalid code
    sentMessages.length = 0;
    await sendWebhook(90001, 'SAI-MA').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('không đúng'))).toBe(true);

    // Valid code -> CONTENT
    sentMessages.length = 0;
    await sendWebhook(90001, 'TEST-CONTENT').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('Gắn kết thành công'))).toBe(true);
    expect(prismaMock.__store.agents.find((a) => a.role === 'CONTENT')?.telegramUserId).toBe('90001');

    // Link VIDEO_AUTO to 90002, then overwrite with 90003
    await sendWebhook(90002, '/start TEST-VIDEO-AUTO').expect(200);
    sentMessages.length = 0;
    await sendWebhook(90003, '/start TEST-VIDEO-AUTO').expect(200);
    expect(prismaMock.__store.agents.find((a) => a.role === 'VIDEO_AUTO')?.telegramUserId).toBe('90003');
    expect(sentMessages.some((m) => m.chatId === '90002' && m.text.includes('được gỡ'))).toBe(true);
    expect(sentMessages.some((m) => m.chatId === '90003' && m.text.includes('ghi đè'))).toBe(true);
  });

  it('supports /chat all -> broadcasts chat:message + agent:action Talking & saves ChatMessage', async () => {
    const chatPromise = new Promise<{ fromAgentId: string; toAgentId: string | null; content: string }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.CHAT_MESSAGE, resolve);
    });
    const actionPromise = new Promise<{ agentId: string; anim: string; text?: string }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_ACTION, resolve);
    });

    sentMessages.length = 0;
    await sendWebhook(90001, '/chat all Chào cả nhà').expect(200);

    const [chatEvt, actionEvt] = await Promise.all([chatPromise, actionPromise]);
    expect(chatEvt).toEqual({
      fromAgentId: 'agent-content',
      toAgentId: null,
      content: 'Chào cả nhà',
    });
    expect(actionEvt).toEqual({
      agentId: 'agent-content',
      anim: 'Talking',
      text: 'Chào cả nhà',
    });
    expect(prismaMock.__store.chatMessages).toHaveLength(1);

    // Wait briefly for async push notification to linked Video Auto user (90003)
    await new Promise((r) => setTimeout(r, 40));
    expect(sentMessages.some((m) => m.chatId === '90003' && m.text.includes('Chào cả nhà'))).toBe(true);
  });

  it('supports /done -> triggers handoff events & pushes task notification to Video Auto user', async () => {
    const updatePromise = new Promise<{ pipelineId: string; currentStep: number }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.PIPELINE_UPDATE, resolve);
    });
    const notifyPromise = new Promise<{ text: string; kind: string }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.SYSTEM_NOTIFY, resolve);
    });

    sentMessages.length = 0;
    await sendWebhook(90001, '/done Kịch bản xong tại https://doc.clb').expect(200);

    const [pipeUpdate, sysNotify] = await Promise.all([updatePromise, notifyPromise]);
    expect(pipeUpdate.currentStep).toBe(2);
    expect(sysNotify.text).toContain('Video Auto');

    // Wait briefly for async PendingNotification delivery
    await new Promise((r) => setTimeout(r, 60));
    expect(
      sentMessages.some(
        (m) =>
          m.chatId === '90003' &&
          m.text.includes('nhiệm vụ mới từ Content') &&
          m.text.includes('Dựng video'),
      ),
    ).toBe(true);
    expect(prismaMock.__store.pendingNotifications[0].consumedByTelegram).toBe(true);

    // Calling /done again with no active step shows clear message
    sentMessages.length = 0;
    await sendWebhook(90001, '/done').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('không giữ bước nào'))).toBe(true);
  });

  it('supports /busy, /move and syntax error hints', async () => {
    const statusPromise = new Promise<{ agentId: string; status: string }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_UPDATE, resolve);
    });
    await sendWebhook(90001, '/busy').expect(200);
    const statusEvt = await statusPromise;
    expect(statusEvt.status).toBe('BUSY');

    const movePromise = new Promise<{ agentId: string; position?: { x: number; z: number } }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_UPDATE, resolve);
    });
    await sendWebhook(90001, '/move bàn họp').expect(200);
    const moveEvt = await movePromise;
    expect(moveEvt.position).toEqual({ x: 0, y: 0, z: 8.2, rotationY: 0 });

    sentMessages.length = 0;
    await sendWebhook(90001, '/move sai-cho').expect(200);
    expect(sentMessages.some((m) => m.chatId === '90001' && m.text.includes('/move <bàn họp|bàn mình|khu nghỉ>'))).toBe(true);
  });
});
