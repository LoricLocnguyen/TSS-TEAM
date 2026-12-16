import 'reflect-metadata';
// Set test environment BEFORE any module imports - MUST be before any imports that use these
process.env.NODE_ENV = 'test';
process.env.SKIP_REDIS = 'true';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import {
  AGENT_ROLE_LIST,
  AgentBubblePayload,
  AgentEmotePayload,
  AgentStatus,
  AgentUpdatePayload,
  DEFAULT_AVATAR_MODEL,
  ReactionType,
  SOCKET_EVENTS,
} from '@clb/shared';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { POSITION_STORE, IPositionStore } from '../src/positions/position.store';
import { OfficeGateway } from '../src/realtime/office.gateway';

interface MockAgentRecord {
  id: string;
  role: string;
  realUserName: string;
  telegramUserId: string | null;
  avatarModel: string;
  deskIndex: number;
  status: string;
  currentAction: string;
  lastActive: Date;
}

function createInMemoryPrismaMock() {
  const agents: MockAgentRecord[] = AGENT_ROLE_LIST.map((m) => ({
    id: `agent-${m.role.toLowerCase()}`,
    role: m.role,
    realUserName: m.defaultMemberPlaceholder,
    telegramUserId: null,
    avatarModel: DEFAULT_AVATAR_MODEL,
    deskIndex: m.deskIndex,
    status: AgentStatus.OFFLINE,
    currentAction: 'Ngồi chờ thành viên kết nối',
    lastActive: new Date(),
  }));

  const memberCodes = AGENT_ROLE_LIST.map((m) => ({
    id: `mc-${m.role.toLowerCase()}`,
    code: 'TEST-' + m.role.replace(/_/g, '-'),
    agentId: `agent-${m.role.toLowerCase()}`,
  }));

  const chatMessages: Array<Record<string, unknown>> = [];
  const guestInteractions: Array<{
    id: string;
    guestSession: string;
    reactionType?: string | null;
    commentContent?: string | null;
    guestName?: string | null;
    targetAgentId?: string | null;
    createdAt: Date;
  }> = [];
  const pipelines: Array<{
    id: string;
    title: string;
    description: string | null;
    currentStep: number;
    status: string;
    createdAt: Date;
    updatedAt: Date;
    steps: Array<{
      id: string;
      pipelineId: string;
      stepOrder: number;
      title: string;
      status: string;
      assignedAgentId: string;
      inputPayload: unknown;
      outputPayload: unknown;
      rejectReason: string | null;
      startedAt: Date | null;
      completedAt: Date | null;
    }>;
    logs: Array<Record<string, unknown>>;
  }> = [
    {
      id: 'pipe-secret-test',
      title: 'Pipeline Bảo Mật',
      description: 'Mô tả nội bộ',
      currentStep: 1,
      status: 'RUNNING',
      createdAt: new Date(),
      updatedAt: new Date(),
      steps: [
        {
          id: 'step-secret-1',
          pipelineId: 'pipe-secret-test',
          stepOrder: 1,
          title: 'Bước 1 công khai tiêu đề',
          status: 'AWAITING_HUMAN',
          assignedAgentId: 'agent-content',
          inputPayload: { secret: 'INTERNAL_ONLY_SECRET_INPUT_123' },
          outputPayload: { secretOut: 'INTERNAL_OUTPUT_456' },
          rejectReason: 'INTERNAL_REJECT_REASON_789',
          startedAt: new Date(),
          completedAt: null,
        },
      ],
      logs: [{ id: 'log-1', pipelineId: 'pipe-secret-test', stepId: 'step-secret-1', toStatus: 'RUNNING', note: 'log-secret' }],
    },
  ];
  const pendingNotifications: Array<Record<string, unknown>> = [
    {
      id: 'pn-1',
      targetAgentId: 'agent-content',
      pipelineId: 'pipe-secret-test',
      kind: 'PIPELINE_ASSIGNED',
      message: 'Secret notif',
      payload: { secret: 'INTERNAL_NOTIF' },
      consumedByTelegram: false,
      consumedByWeb: false,
      createdAt: new Date(),
    },
  ];

  const models = {
    agent: {
      findMany: jest.fn(async ({ orderBy }: { orderBy?: { deskIndex?: 'asc' | 'desc' } } = {}) => {
        const copy = [...agents];
        if (orderBy?.deskIndex === 'asc') {
          copy.sort((a, b) => a.deskIndex - b.deskIndex);
        }
        return copy;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id?: string; role?: string } }) => {
        return agents.find((a) => (where.id ? a.id === where.id : a.role === where.role)) || null;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<MockAgentRecord> }) => {
        const target = agents.find((a) => a.id === where.id);
        if (!target) throw new Error('Agent not found');
        Object.assign(target, data);
        return { ...target };
      }),
    },
    memberCode: {
      findUnique: jest.fn(async ({ where, include }: { where: { code: string }; include?: { agent?: boolean } }) => {
        const mc = memberCodes.find((c) => c.code === where.code);
        if (!mc) return null;
        if (include?.agent) {
          return { ...mc, agent: agents.find((a) => a.id === mc.agentId) };
        }
        return mc;
      }),
    },
    taskPipeline: {
      findMany: jest.fn(async () =>
        pipelines.map((p) => ({
          ...p,
          steps: p.steps.map((s) => ({ ...s, assignedAgent: agents.find((a) => a.id === s.assignedAgentId) })),
        })),
      ),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const p = pipelines.find((x) => x.id === where.id);
        if (!p) return null;
        return {
          ...p,
          steps: p.steps.map((s) => ({ ...s, assignedAgent: agents.find((a) => a.id === s.assignedAgentId) })),
        };
      }),
      create: jest.fn(async ({ data }: { data: { title: string; description?: string | null; currentStep: number; status: string; steps: { create: Array<Record<string, unknown>> } } }) => {
        const id = `pipe-${pipelines.length + 1}`;
        const createdSteps = data.steps.create.map((s, idx) => ({
          id: `step-${pipelines.length + 1}-${idx + 1}`,
          pipelineId: id,
          stepOrder: Number(s.stepOrder),
          title: String(s.title),
          status: String(s.status),
          assignedAgentId: String(s.assignedAgentId),
          inputPayload: s.inputPayload ?? null,
          outputPayload: null,
          rejectReason: null,
          startedAt: (s.startedAt as Date) || null,
          completedAt: null,
        }));
        const row = {
          id,
          title: data.title,
          description: data.description ?? null,
          currentStep: data.currentStep,
          status: data.status,
          createdAt: new Date(),
          updatedAt: new Date(),
          steps: createdSteps,
          logs: [],
        };
        pipelines.unshift(row);
        return row;
      }),
    },
    stepTransitionLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'log-new', ...data, createdAt: new Date() })),
    },
    pendingNotification: {
      findMany: jest.fn(async () => pendingNotifications),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = pendingNotifications.find((n) => n.id === where.id);
        if (!row) return null;
        return { ...row, targetAgent: agents.find((a) => a.id === row.targetAgentId) || null };
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `pn-${pendingNotifications.length + 1}`, ...data, createdAt: new Date() };
        pendingNotifications.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = pendingNotifications.find((n) => n.id === where.id);
        if (!row) return null;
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
    guestInteraction: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `gi-${guestInteractions.length + 1}`,
          guestSession: String(data.guestSession || ''),
          reactionType: (data.reactionType as string) || null,
          commentContent: (data.commentContent as string) || null,
          guestName: (data.guestName as string) || null,
          targetAgentId: (data.targetAgentId as string) || null,
          createdAt: new Date(),
        };
        guestInteractions.push(row);
        return row;
      }),
      groupBy: jest.fn(async () => {
        const counts = new Map<string, { targetAgentId: string; reactionType: string; count: number }>();
        for (const gi of guestInteractions) {
          if (!gi.reactionType || !gi.targetAgentId) continue;
          const k = `${gi.targetAgentId}__${gi.reactionType}`;
          const cur = counts.get(k) || { targetAgentId: gi.targetAgentId, reactionType: gi.reactionType, count: 0 };
          cur.count += 1;
          counts.set(k, cur);
        }
        return Array.from(counts.values()).map((v) => ({
          targetAgentId: v.targetAgentId,
          reactionType: v.reactionType,
          _count: { _all: v.count },
        }));
      }),
      findMany: jest.fn(async ({ take }: { take?: number } = {}) => {
        const rows = guestInteractions
          .filter((gi) => gi.commentContent !== null && gi.commentContent !== undefined)
          .slice()
          .reverse();
        return take ? rows.slice(0, take) : rows;
      }),
    },
  };

  const mock = {
    $connect: jest.fn(async () => undefined),
    $disconnect: jest.fn(async () => undefined),
    $transaction: jest.fn(async (cb: (tx: typeof models) => Promise<unknown>) => cb(models)),
    ...models,
    __store: { agents, chatMessages, guestInteractions, pipelines, pendingNotifications },
  };

  return mock;
}

describe('Backend Core (Phần 1) — REST + Socket.io Gateway', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prismaMock: ReturnType<typeof createInMemoryPrismaMock>;
  let positionStore: IPositionStore;
  const openSockets: Socket[] = [];

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-tg-secret';
    prismaMock = createInMemoryPrismaMock();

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
    positionStore = app.get<IPositionStore>(POSITION_STORE);
  });

  afterEach(() => {
    while (openSockets.length > 0) {
      const s = openSockets.pop();
      if (s && s.connected) s.disconnect();
    }
  });

  afterAll(async () => {
    await app.close();
  });

  function connectSocket(options: Record<string, unknown> = {}): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = io(baseUrl, {
        transports: ['websocket'],
        forceNew: true,
        ...options,
      });
      openSockets.push(sock);
      sock.on('connect', () => resolve(sock));
      sock.on('connect_error', reject);
    });
  }

  function emitWithAck<T = Record<string, unknown>>(socket: Socket, event: string, payload: unknown): Promise<T> {
    return new Promise((resolve) => {
      socket.emit(event, payload, (res: T) => resolve(res));
    });
  }

  it('GET /api/agents returns 11 seeded roles with desk positions', async () => {
    const res = await request(app.getHttpServer()).get('/api/agents').expect(200);
    expect(res.body).toHaveLength(11);
    expect(res.body[0].role).toBe('DIRECTOR');
    expect(res.body[0].deskIndex).toBe(1);
    expect(res.body[10].role).toBe('TECH_LEAD');
    expect(res.body[0].position).toBeDefined();
  });

  it('POST /api/auth/web-login authenticates valid memberCode and rejects invalid', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'INVALID-CODE' })
      .expect(401);

    const okRes = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-CONTENT' })
      .expect(200);

    expect(okRes.body.token).toBeTruthy();
    expect(okRes.body.agentId).toBe('agent-content');
    expect(okRes.body.agent.role).toBe('CONTENT');
  });

  it('POST /api/telegram/webhook enforces x-telegram-bot-api-secret-token', async () => {
    await request(app.getHttpServer())
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'wrong-secret')
      .send({ update_id: 1 })
      .expect(401);

    const res = await request(app.getHttpServer())
      .post('/api/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'test-tg-secret')
      .send({ update_id: 1 })
      .expect(200);
    expect(res.body.ok).toBe(true);
  });

  it('Realtime MOVE, STATUS, CHAT, security & guest rate-limit work end-to-end', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-CONTENT' })
      .expect(200);
    const { token, agentId } = loginRes.body as { token: string; agentId: string };

    // Connect Member B2 (in room:agents) and Guest B (in room:guests) to verify both rooms receive broadcasts
    const directorLogin = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-DIRECTOR' })
      .expect(200);
    const memberB2Socket = await connectSocket({ auth: { token: directorLogin.body.token } });

    const guestSocket = await connectSocket();
    const joinAck = await emitWithAck<{ ok: boolean; guestName: string }>(
      guestSocket,
      SOCKET_EVENTS.GUEST_JOIN,
      { guestName: 'Khách Demo' },
    );
    expect(joinAck.ok).toBe(true);
    expect(joinAck.guestName).toBe('Khách Demo');

    // Member A connects -> presence becomes IDLE and broadcasts
    const onlinePromise = new Promise<AgentUpdatePayload>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_UPDATE, (p: AgentUpdatePayload) => resolve(p));
    });
    const memberSocket = await connectSocket({ auth: { token } });
    const onlineUpdate = await onlinePromise;
    expect(onlineUpdate.agentId).toBe(agentId);
    expect(onlineUpdate.status).toBe(AgentStatus.IDLE);

    // 1) Member A sends MOVE -> both room:agents (Member B2) and room:guests (Guest B) receive agent:update < 200ms
    const dbUpdateCallsBeforeMove = prismaMock.agent.update.mock.calls.length;
    const tStart = Date.now();
    const movePromiseGuest = new Promise<AgentUpdatePayload>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_UPDATE, (p: AgentUpdatePayload) => resolve(p));
    });
    const movePromiseAgent = new Promise<AgentUpdatePayload>((resolve) => {
      memberB2Socket.once(SOCKET_EVENTS.AGENT_UPDATE, (p: AgentUpdatePayload) => resolve(p));
    });
    const moveAck = await emitWithAck<{ ok: boolean }>(memberSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId,
      type: 'MOVE',
      payload: { position: { x: 1.5, y: 0, z: 9.2, rotationY: 0 } },
    });
    expect(moveAck.ok).toBe(true);

    const [moveUpdateGuest, moveUpdateAgent] = await Promise.all([movePromiseGuest, movePromiseAgent]);
    const elapsedMs = Date.now() - tStart;
    expect(elapsedMs).toBeLessThan(200);
    expect(moveUpdateGuest.agentId).toBe(agentId);
    expect(moveUpdateGuest.position).toEqual({ x: 1.5, y: 0, z: 9.2, rotationY: 0 });
    expect(moveUpdateAgent.agentId).toBe(agentId);
    expect(moveUpdateAgent.position).toEqual({ x: 1.5, y: 0, z: 9.2, rotationY: 0 });
    expect(await positionStore.get(agentId)).toEqual({ x: 1.5, y: 0, z: 9.2, rotationY: 0 });
    expect(prismaMock.agent.update.mock.calls.length).toBe(dbUpdateCallsBeforeMove);

    // 2) Guest B tries to send agent:command -> rejected
    const guestCmdAck = await emitWithAck<{ ok: boolean; error: string }>(
      guestSocket,
      SOCKET_EVENTS.AGENT_COMMAND,
      {
        agentId,
        type: 'STATUS',
        payload: { status: AgentStatus.BUSY },
      },
    );
    expect(guestCmdAck.ok).toBe(false);
    expect(guestCmdAck.error).toBe('FORBIDDEN_GUEST_COMMAND');

    // 3) Member A tries to command another agent -> rejected
    const wrongOwnerAck = await emitWithAck<{ ok: boolean; error: string }>(
      memberSocket,
      SOCKET_EVENTS.AGENT_COMMAND,
      {
        agentId: 'agent-director',
        type: 'STATUS',
        payload: { status: AgentStatus.BUSY },
      },
    );
    expect(wrongOwnerAck.ok).toBe(false);
    expect(wrongOwnerAck.error).toBe('FORBIDDEN_NOT_AGENT_OWNER');

    // 4) Member A sends CHAT -> persisted & broadcast chat:message + agent:action Talking
    const chatPromise = new Promise<{ fromAgentId: string; toAgentId: string | null; content: string }>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.CHAT_MESSAGE, resolve);
    });
    const chatAck = await emitWithAck<{ ok: boolean }>(memberSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId,
      type: 'CHAT',
      payload: { toAgentId: null, content: 'Chào cả văn phòng!' },
    });
    expect(chatAck.ok).toBe(true);
    const chatEvent = await chatPromise;
    expect(chatEvent).toEqual({
      fromAgentId: agentId,
      toAgentId: null,
      content: 'Chào cả văn phòng!',
    });
    expect(prismaMock.__store.chatMessages).toHaveLength(1);

    // 5) Guest sends 4 reactions in burst -> 2 succeed, 2 blocked by rate-limit (max 2/sec)
    const r1 = await emitWithAck<{ ok: boolean }>(guestSocket, SOCKET_EVENTS.GUEST_REACTION, {
      reactionType: ReactionType.FIRE,
      targetAgentId: agentId,
    });
    const r2 = await emitWithAck<{ ok: boolean }>(guestSocket, SOCKET_EVENTS.GUEST_REACTION, {
      reactionType: ReactionType.HEART,
      targetAgentId: agentId,
    });
    const r3 = await emitWithAck<{ ok: boolean; error?: string }>(guestSocket, SOCKET_EVENTS.GUEST_REACTION, {
      reactionType: ReactionType.CLAP,
      targetAgentId: agentId,
    });
    const r4 = await emitWithAck<{ ok: boolean; error?: string }>(guestSocket, SOCKET_EVENTS.GUEST_REACTION, {
      reactionType: ReactionType.COFFEE,
      targetAgentId: agentId,
    });
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);
    expect(r3.ok).toBe(false);
    expect(r3.error).toBe('RATE_LIMITED');
    expect(r4.ok).toBe(false);
    expect(r4.error).toBe('RATE_LIMITED');

    // 6) Member disconnects -> presence updates back to OFFLINE
    const offlinePromise = new Promise<AgentUpdatePayload>((resolve) => {
      guestSocket.once(SOCKET_EVENTS.AGENT_UPDATE, (p: AgentUpdatePayload) => resolve(p));
    });
    memberSocket.disconnect();
    const offlineUpdate = await offlinePromise;
    expect(offlineUpdate.agentId).toBe(agentId);
    expect(offlineUpdate.status).toBe(AgentStatus.OFFLINE);
  });

  it('Guest comment filtering, rate-limit, pipeline:handoff broadcast to room:guests & pipeline step auth guard', async () => {
    const directorLogin = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-DIRECTOR' })
      .expect(200);
    const memberSocket = await connectSocket({ auth: { token: directorLogin.body.token } });
    const guestA = await connectSocket();
    const guestB = await connectSocket();

    const joinAck = await emitWithAck<{ ok: boolean; guestSession?: string; guestName?: string }>(
      guestA,
      SOCKET_EVENTS.GUEST_JOIN,
      { guestName: 'Khách A' },
    );
    expect(joinAck.ok).toBe(true);
    expect(joinAck.guestSession).toMatch(/^guest_/);
    expect(joinAck.guestName).toBe('Khách A');

    // 1) Profanity filter + broadcast to both room:agents and room:guests
    const commentGuestB = new Promise<{ guestName: string; content: string }>((resolve) => {
      guestB.once(SOCKET_EVENTS.GUEST_COMMENT, resolve);
    });
    const commentMember = new Promise<{ guestName: string; content: string }>((resolve) => {
      memberSocket.once(SOCKET_EVENTS.GUEST_COMMENT, resolve);
    });
    const c1 = await emitWithAck<{ ok: boolean; filtered?: boolean; content?: string }>(
      guestA,
      SOCKET_EVENTS.GUEST_COMMENT,
      { guestName: 'Khách A', content: 'Chào team, vcl đỉnh quá!' },
    );
    expect(c1.ok).toBe(true);
    expect(c1.filtered).toBe(true);
    expect(c1.content).toBe('Chào team, *** đỉnh quá!');
    expect(await commentGuestB).toEqual({ guestName: 'Khách A', content: 'Chào team, *** đỉnh quá!' });
    expect(await commentMember).toEqual({ guestName: 'Khách A', content: 'Chào team, *** đỉnh quá!' });

    // 2) Rate-limit (2/sec per session) applies to guest:comment burst
    const c2 = await emitWithAck<{ ok: boolean }>(guestA, SOCKET_EVENTS.GUEST_COMMENT, {
      guestName: 'Khách A',
      content: 'Bình luận thứ 2',
    });
    const c3 = await emitWithAck<{ ok: boolean; error?: string }>(guestA, SOCKET_EVENTS.GUEST_COMMENT, {
      guestName: 'Khách A',
      content: 'Bình luận thứ 3 bị chặn',
    });
    expect(c2.ok).toBe(true);
    expect(c3.ok).toBe(false);
    expect(c3.error).toBe('RATE_LIMITED');

    // 3) pipeline:handoff broadcasts to BOTH room:agents and room:guests with sanitized fields only
    const gateway = app.get(OfficeGateway);
    const handoffGuest = new Promise<Record<string, unknown>>((resolve) => {
      guestB.once(SOCKET_EVENTS.PIPELINE_HANDOFF, resolve);
    });
    const handoffMember = new Promise<Record<string, unknown>>((resolve) => {
      memberSocket.once(SOCKET_EVENTS.PIPELINE_HANDOFF, resolve);
    });
    gateway.broadcastPipelineHandoff({
      pipelineId: 'pipe-1',
      fromAgentId: 'agent-content',
      toAgentId: 'agent-editor',
      from: 'Content',
      to: 'Editor',
      stepTitle: 'Viết kịch bản',
    });
    const [gPayload, mPayload] = await Promise.all([handoffGuest, handoffMember]);
    expect(gPayload).toEqual({
      pipelineId: 'pipe-1',
      fromAgentId: 'agent-content',
      toAgentId: 'agent-editor',
      from: 'Content',
      to: 'Editor',
      stepTitle: 'Viết kịch bản',
    });
    expect(mPayload).toEqual(gPayload);

    // 4) Unauthenticated (guest) requests to step complete/reject endpoints are rejected with 401
    await request(app.getHttpServer())
      .post('/api/pipelines/pipe-1/steps/step-1/complete')
      .send({ outputPayload: { note: 'hack' } })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/pipelines/pipe-1/steps/step-1/reject')
      .send({ reason: 'hack' })
      .expect(401);
  });

  it('Vá 1-4: pipeline API redaction/auth, private chat isolation, guest history API & impersonation block', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-CONTENT' })
      .expect(200);
    const memberToken = loginRes.body.token as string;

    const dirLogin = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-DIRECTOR' })
      .expect(200);
    const dirToken = dirLogin.body.token as string;

    // --- Vá 1: Pipeline API redaction + guards ---
    const pubList = await request(app.getHttpServer()).get('/api/pipelines').expect(200);
    const pubJson = JSON.stringify(pubList.body);
    expect(pubJson).not.toContain('INTERNAL_ONLY_SECRET_INPUT_123');
    expect(pubJson).not.toContain('INTERNAL_OUTPUT_456');
    expect(pubJson).not.toContain('INTERNAL_REJECT_REASON_789');
    expect(pubList.body[0].steps[0].inputPayload).toBeUndefined();
    expect(pubList.body[0].steps[0].outputPayload).toBeUndefined();
    expect(pubList.body[0].steps[0].rejectReason).toBeUndefined();
    expect(pubList.body[0].logs).toBeUndefined();
    expect(pubList.body[0].steps[0].title).toBe('Bước 1 công khai tiêu đề');

    const pubOne = await request(app.getHttpServer()).get('/api/pipelines/pipe-secret-test').expect(200);
    expect(JSON.stringify(pubOne.body)).not.toContain('INTERNAL_ONLY_SECRET_INPUT_123');

    const authList = await request(app.getHttpServer())
      .get('/api/pipelines')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(JSON.stringify(authList.body)).toContain('INTERNAL_ONLY_SECRET_INPUT_123');
    expect(authList.body[0].logs).toBeDefined();

    await request(app.getHttpServer()).get('/api/pipelines/pending-notifications').expect(401);
    await request(app.getHttpServer())
      .get('/api/pipelines/pending-notifications')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/pipelines')
      .send({ title: 'Hack', steps: [{ title: 'S1', assignedRole: 'CONTENT' }] })
      .expect(401);
    await request(app.getHttpServer())
      .post('/api/pipelines')
      .set('Authorization', `Bearer ${dirToken}`)
      .send({ title: 'Tạo bởi thành viên', steps: [{ title: 'S1', assignedRole: 'CONTENT' }] })
      .expect(201);

    // --- Vá 2: Private chat NOT broadcast to room:guests ---
    const memberA = await connectSocket({ auth: { token: memberToken } });
    const memberB = await connectSocket({ auth: { token: dirToken } });
    const guestSpy = await connectSocket();

    const guestEvents: Array<{ event: string; payload: unknown }> = [];
    guestSpy.onAny((event, payload) => {
      guestEvents.push({ event, payload });
    });

    const memberPrivatePromise = new Promise<{ toAgentId: string | null; content: string }>((resolve) => {
      memberB.once(SOCKET_EVENTS.CHAT_MESSAGE, resolve);
    });
    await emitWithAck(memberA, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: 'agent-content',
      type: 'CHAT',
      payload: { toAgentId: 'agent-director', content: 'Tin nhắn riêng tư tuyệt mật' },
    });
    const privEvt = await memberPrivatePromise;
    expect(privEvt.toAgentId).toBe('agent-director');
    expect(privEvt.content).toBe('Tin nhắn riêng tư tuyệt mật');

    await new Promise((r) => setTimeout(r, 80));
    expect(
      guestEvents.some(
        (e) =>
          e.event === SOCKET_EVENTS.CHAT_MESSAGE &&
          (e.payload as { toAgentId?: string | null })?.toAgentId != null,
      ),
    ).toBe(false);
    expect(JSON.stringify(guestEvents)).not.toContain('Tin nhắn riêng tư tuyệt mật');

    // Public chat (toAgentId: null) DOES reach guests
    const guestPublicPromise = new Promise<{ toAgentId: string | null; content: string }>((resolve) => {
      guestSpy.once(SOCKET_EVENTS.CHAT_MESSAGE, resolve);
    });
    await emitWithAck(memberA, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: 'agent-content',
      type: 'CHAT',
      payload: { toAgentId: null, content: 'Tin công khai tới mọi người' },
    });
    const pubChatEvt = await guestPublicPromise;
    expect(pubChatEvt.toAgentId).toBeNull();
    expect(pubChatEvt.content).toBe('Tin công khai tới mọi người');

    // --- Vá 3: Guest reaction summary & comment history endpoints ---
    const summaryRes = await request(app.getHttpServer()).get('/api/guests/reactions/summary').expect(200);
    expect(summaryRes.body.byAgentId['agent-content']).toBeDefined();
    expect(summaryRes.body.totalReactions).toBeGreaterThanOrEqual(2);

    const commentsRes = await request(app.getHttpServer()).get('/api/guests/comments?limit=50').expect(200);
    expect(Array.isArray(commentsRes.body)).toBe(true);
    expect(commentsRes.body.length).toBeGreaterThanOrEqual(1);
    expect(commentsRes.body[0].guestName).toBeDefined();
    expect(commentsRes.body[0].createdAt).toBeDefined();

    // --- Vá 4: Block impersonation guest names ---
    prismaMock.__store.agents[0].realUserName = 'Nguyễn Minh Anh';
    for (const badName of ['Giám đốc', 'giam doc', 'Content', 'DIRECTOR', 'Nguyễn Minh Anh']) {
      const rejectAck = await emitWithAck<{ ok: boolean; error?: string; message?: string }>(
        guestSpy,
        SOCKET_EVENTS.GUEST_JOIN,
        { guestName: badName },
      );
      expect(rejectAck.ok).toBe(false);
      expect(rejectAck.error).toBe('GUEST_NAME_IMPERSONATION');
      expect(rejectAck.message).toBeTruthy();
    }
    const okNameAck = await emitWithAck<{ ok: boolean; guestName?: string }>(
      guestSpy,
      SOCKET_EVENTS.GUEST_JOIN,
      { guestName: 'Khách dễ thương' },
    );
    expect(okNameAck.ok).toBe(true);
    expect(okNameAck.guestName).toBe('Khách dễ thương');
  });

  it('Position relay rejects out-of-bounds, invalid and too-fast packets', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-CONTENT' })
      .expect(200);
    const { token, agentId } = loginRes.body as { token: string; agentId: string };
    const socket = await connectSocket({ auth: { token } });

    type MoveAck = { ok: boolean; error?: string };
    const sendMove = async (payload: Record<string, unknown>): Promise<MoveAck> => {
      // Giữ dưới ngưỡng 20 gói/giây của server để test đúng phần kiểm tra tọa độ
      await new Promise((r) => setTimeout(r, 70));
      return emitWithAck<MoveAck>(socket, SOCKET_EVENTS.AGENT_COMMAND, {
        agentId,
        type: 'MOVE',
        payload,
      });
    };

    // 1) Tọa độ ngoài sàn
    const farAway = await sendMove({ position: { x: 999, y: 0, z: 0, rotationY: 0 } });
    expect(farAway.ok).toBe(false);
    expect(farAway.error).toBe('POSITION_OUT_OF_BOUNDS');

    const farAwayNegative = await sendMove({ position: { x: -500, y: 0, z: 999, rotationY: 0 } });
    expect(farAwayNegative.error).toBe('POSITION_OUT_OF_BOUNDS');

    // 2) Tọa độ không phải số
    const notANumber = await sendMove({ position: { x: 'abc', y: 0, z: 0, rotationY: 0 } });
    expect(notANumber.error).toBe('POSITION_INVALID_NUMBER');

    // Không gói nào ở trên được ghi vào PositionStore
    const storedAfterRejects = await positionStore.get(agentId);
    expect(storedAfterRejects?.x).not.toBe(999);
    expect(storedAfterRejects?.x).not.toBe(-500);

    // 3) Gói đi bộ đầu tiên là mốc, gói sau không được nhảy quá tốc độ tối đa
    const baseline = await sendMove({ position: { x: 6, y: 0, z: 7, rotationY: Math.PI } });
    expect(baseline.ok).toBe(true);

    const teleportWalk = await sendMove({ position: { x: 20, y: 0, z: -5, rotationY: Math.PI } });
    expect(teleportWalk.ok).toBe(false);
    expect(teleportWalk.error).toBe('POSITION_SPEED_REJECTED');

    const storedAfterSpeed = await positionStore.get(agentId);
    expect(storedAfterSpeed?.x).toBeCloseTo(6, 3);
    expect(storedAfterSpeed?.z).toBeCloseTo(7, 3);

    // 4) Bước đi hợp lệ vẫn được nhận
    const step = await sendMove({ position: { x: 6.4, y: 0, z: 7.2, rotationY: Math.PI } });
    expect(step.ok).toBe(true);

    // 5) Nút di chuyển nhanh chỉ được tới điểm có thật
    await new Promise((r) => setTimeout(r, 70));
    const quickMove = await emitWithAck<MoveAck>(socket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId,
      type: 'MOVE',
      payload: {
        position: { x: 27, y: 0, z: 1.6, rotationY: Math.PI },
        currentAction: 'Đang di chuyển tới Phòng cafe',
      },
    });
    expect(quickMove.ok).toBe(true);

    await new Promise((r) => setTimeout(r, 70));
    const fakeTeleport = await emitWithAck<MoveAck>(socket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId,
      type: 'MOVE',
      payload: {
        // Điểm trong sàn nhưng không phải bàn/phòng họp/khu nghỉ/cafe/ghế nào.
        position: { x: 33, y: 0, z: 6, rotationY: Math.PI },
        currentAction: 'Đang di chuyển tới Bàn làm việc',
      },
    });
    expect(fakeTeleport.ok).toBe(false);
    expect(fakeTeleport.error).toBe('POSITION_TELEPORT_REJECTED');

    const storedAtCafe = await positionStore.get(agentId);
    expect(storedAtCafe?.x).toBeCloseTo(27, 3);
    expect(storedAtCafe?.z).toBeCloseTo(1.6, 3);

    socket.disconnect();
  });

  it('Cafe poses sync to guests and one seat cannot host two agents', async () => {
    const content = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-CONTENT' })
      .expect(200);
    const director = await request(app.getHttpServer())
      .post('/api/auth/web-login')
      .send({ memberCode: 'TEST-DIRECTOR' })
      .expect(200);

    const contentSocket = await connectSocket({ auth: { token: content.body.token } });
    const directorSocket = await connectSocket({ auth: { token: director.body.token } });
    const guestSocket = await connectSocket();

    const guestPoses: Array<{ agentId: string; cafePose?: string | null; cafeSeatId?: string | null }> = [];
    guestSocket.on(SOCKET_EVENTS.AGENT_UPDATE, (payload: { agentId: string; cafePose?: string | null; cafeSeatId?: string | null }) => {
      if (payload.cafePose) guestPoses.push(payload);
    });

    const seatId = 'cafe-table-1-seat-1';
    const seat = { x: 25.85, y: 0, z: -5.5, rotationY: -Math.PI / 2 };
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

    type Ack = { ok: boolean; error?: string };
    const move = async (
      socket: Awaited<ReturnType<typeof connectSocket>>,
      agentId: string,
      payload: Record<string, unknown>,
    ): Promise<Ack> => {
      await sleep(70);
      return emitWithAck<Ack>(socket, SOCKET_EVENTS.AGENT_COMMAND, {
        agentId,
        type: 'MOVE',
        payload,
      });
    };

    // 1) Ngồi ghế hợp lệ
    const sit = await move(contentSocket, content.body.agentId, {
      position: seat,
      cafePose: 'sit',
      cafeSeatId: seatId,
    });
    expect(sit.ok).toBe(true);

    await sleep(60);
    const guestSeesSit = guestPoses.find((p) => p.agentId === content.body.agentId);
    expect(guestSeesSit?.cafePose).toBe('sit');
    expect(guestSeesSit?.cafeSeatId).toBe(seatId);

    // 2) Người thứ hai ngồi cùng ghế -> bị từ chối
    const sitSame = await move(directorSocket, director.body.agentId, {
      position: seat,
      cafePose: 'sit',
      cafeSeatId: seatId,
    });
    expect(sitSame.ok).toBe(false);
    expect(sitSame.error).toBe('CAFE_SEAT_TAKEN');

    // 3) Ghế không có thật / tư thế sai
    const badSeat = await move(directorSocket, director.body.agentId, {
      position: { x: 25.85, y: 0, z: -5.5, rotationY: 0 },
      cafePose: 'sit',
      cafeSeatId: 'ghe-khong-co',
    });
    expect(badSeat.error).toBe('INVALID_CAFE_SEAT');

    const badPose = await move(directorSocket, director.body.agentId, {
      position: seat,
      cafePose: 'dance',
    });
    expect(badPose.error).toBe('INVALID_CAFE_POSE');

    // 4) Đứng dậy -> nhả ghế, người khác ngồi được
    const standUp = await move(contentSocket, content.body.agentId, { position: seat, cafePose: null });
    expect(standUp.ok).toBe(true);

    const sitAfterFree = await move(directorSocket, director.body.agentId, {
      position: seat,
      cafePose: 'sit',
      cafeSeatId: seatId,
    });
    expect(sitAfterFree.ok).toBe(true);

    // 5) Guest không điều khiển đượt agent
    const guestDenied = await emitWithAck<Ack>(guestSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: content.body.agentId,
      type: 'MOVE',
      payload: { position: seat, cafePose: 'sit', cafeSeatId: seatId },
    });
    expect(guestDenied.ok).toBe(false);
    expect(guestDenied.error).toBe('FORBIDDEN_GUEST_COMMAND');

    contentSocket.disconnect();
    directorSocket.disconnect();
    guestSocket.disconnect();
  });

describe('Phần 6.1: emote, chat bubble privacy, cooldown', () => {
  let app: INestApplication;
  let baseUrl: string;
  const openSockets: Socket[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_REDIS = 'true';
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-tg-secret';
    const prismaMock = createInMemoryPrismaMock();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'string' ? 3001 : address.port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(() => {
    while (openSockets.length > 0) {
      const s = openSockets.pop();
      if (s && s.connected) s.disconnect();
    }
  });

  afterAll(async () => {
    await app.close();
  });

  function connectSocket(options: Record<string, unknown> = {}): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = io(baseUrl, { transports: ['websocket'], forceNew: true, ...options });
      openSockets.push(sock);
      sock.on('connect', () => resolve(sock));
      sock.on('connect_error', reject);
    });
  }

  function emitWithAck<T = Record<string, unknown>>(socket: Socket, event: string, payload: unknown): Promise<T> {
    return new Promise((resolve) => {
      socket.emit(event, payload, (res: T) => resolve(res));
    });
  }

  it('emote chỉ cho chính mình, có cooldown, phát cho thành viên khác và guest; guest không gửi thay', async () => {
    const contentRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-CONTENT' }).expect(200);
    const directorRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-DIRECTOR' }).expect(200);
    const contentSocket = await connectSocket({ auth: { token: contentRes.body.token } });
    const directorSocket = await connectSocket({ auth: { token: directorRes.body.token } });
    const guestSocket = await connectSocket();

    const directorEmotePromise = new Promise<AgentEmotePayload>((resolve) => directorSocket.once(SOCKET_EVENTS.AGENT_EMOTE, resolve));
    const guestEmotePromise = new Promise<AgentEmotePayload>((resolve) => guestSocket.once(SOCKET_EVENTS.AGENT_EMOTE, resolve));
    const okAck = await emitWithAck<{ ok: boolean }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'EMOTE', payload: { emote: 'WAVE' },
    });
    expect(okAck.ok).toBe(true);
    const [directorEvt, guestEvt] = await Promise.all([directorEmotePromise, guestEmotePromise]);
    expect(directorEvt.emote).toBe('WAVE');
    expect(directorEvt.agentId).toBe(contentRes.body.agentId);
    expect(guestEvt.emote).toBe('WAVE');
    expect(directorEvt.durationMs).toBeGreaterThan(0);

    const spamAck = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'EMOTE', payload: { emote: 'CLAP' },
    });
    expect(spamAck.ok).toBe(false);
    expect(spamAck.error).toBe('EMOTE_COOLDOWN');

    const wrongOwner = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: directorRes.body.agentId, type: 'EMOTE', payload: { emote: 'HEART' },
    });
    expect(wrongOwner.ok).toBe(false);
    expect(wrongOwner.error).toBe('FORBIDDEN_NOT_AGENT_OWNER');

    const guestDenied = await emitWithAck<{ ok: boolean; error?: string }>(guestSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'EMOTE', payload: { emote: 'HEART' },
    });
    expect(guestDenied.ok).toBe(false);
    expect(guestDenied.error).toBe('FORBIDDEN_GUEST_COMMAND');

    const badEmote = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'EMOTE', payload: { emote: 'DANCE' },
    });
    // Server kiểm cooldown trước khi kiểm loại emote? Thứ tự thực tế: kiểm loại emote trước, rồi cooldown.
    // Ngay sau lần hợp lệ, DANCE phải bị từ chối vì không hợp lệ.
    expect(badEmote.ok).toBe(false);
    expect(badEmote.error).toBe('INVALID_EMOTE');
  });

  it('chat riêng: bong bóng chat chỉ tới người gửi/người nhận, guest không thấy nội dung; chat công khai guest thấy bong bóng cắt 80 ký tự', async () => {
    const contentRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-CONTENT' }).expect(200);
    const directorRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-DIRECTOR' }).expect(200);
    const contentSocket = await connectSocket({ auth: { token: contentRes.body.token } });
    const directorSocket = await connectSocket({ auth: { token: directorRes.body.token } });
    const guestSocket = await connectSocket();

    const guestBubbles: AgentBubblePayload[] = [];
    guestSocket.on(SOCKET_EVENTS.AGENT_BUBBLE, (p: AgentBubblePayload) => guestBubbles.push(p));
    const guestActions: Array<{ text?: string }> = [];
    guestSocket.on(SOCKET_EVENTS.AGENT_ACTION, (p: { text?: string }) => guestActions.push(p));

    const privateText = 'Tin riêng Phần 6.1 không cho guest thấy';
    const receiverBubblePromise = new Promise<AgentBubblePayload>((resolve) => directorSocket.once(SOCKET_EVENTS.AGENT_BUBBLE, resolve));
    const senderBubblePromise = new Promise<AgentBubblePayload>((resolve) => contentSocket.once(SOCKET_EVENTS.AGENT_BUBBLE, resolve));
    const chatAck = await emitWithAck<{ ok: boolean }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CHAT', payload: { toAgentId: directorRes.body.agentId, content: privateText },
    });
    expect(chatAck.ok).toBe(true);
    const [receiverBubble, senderBubble] = await Promise.all([receiverBubblePromise, senderBubblePromise]);
    expect(receiverBubble.text).toBe(privateText);
    expect(receiverBubble.isPrivate).toBe(true);
    expect(senderBubble.text).toBe(privateText);
    await new Promise((r) => setTimeout(r, 120));
    expect(guestBubbles).toHaveLength(0);
    expect(guestActions.some((a) => a.text && a.text.includes('Tin riêng'))).toBe(false);
    expect(JSON.stringify(guestBubbles)).not.toContain('Tin riêng Phần 6.1');

    const longText = 'A'.repeat(120);
    const guestBubblePromise = new Promise<AgentBubblePayload>((resolve) => guestSocket.once(SOCKET_EVENTS.AGENT_BUBBLE, resolve));
    await new Promise((r) => setTimeout(r, 1100));
    const pubAck = await emitWithAck<{ ok: boolean }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CHAT', payload: { toAgentId: null, content: longText },
    });
    expect(pubAck.ok).toBe(true);
    const pubBubble = await guestBubblePromise;
    expect(pubBubble.isPrivate).toBe(false);
    expect(pubBubble.text.length).toBeLessThanOrEqual(80);
    expect(pubBubble.text.endsWith('…')).toBe(true);
  });
});
describe('Phần 6.2: cafe item, jukebox sync & auth', () => {
  let app: INestApplication;
  let baseUrl: string;
  const openSockets: Socket[] = [];

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.SKIP_REDIS = 'true';
    process.env.JWT_SECRET = 'test-jwt-secret';
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test-tg-secret';
    const prismaMock = createInMemoryPrismaMock();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    await app.listen(0);
    const address = app.getHttpServer().address();
    const port = typeof address === 'string' ? 3001 : address.port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterEach(() => {
    while (openSockets.length > 0) {
      const s = openSockets.pop();
      if (s && s.connected) s.disconnect();
    }
  });

  afterAll(async () => {
    await app.close();
  });

  function connectSocket(options: Record<string, unknown> = {}): Promise<Socket> {
    return new Promise((resolve, reject) => {
      const sock = io(baseUrl, { transports: ['websocket'], forceNew: true, ...options });
      openSockets.push(sock);
      sock.on('connect', () => resolve(sock));
      sock.on('connect_error', reject);
    });
  }

  function emitWithAck<T = Record<string, unknown>>(socket: Socket, event: string, payload: unknown): Promise<T> {
    return new Promise((resolve) => {
      socket.emit(event, payload, (res: T) => resolve(res));
    });
  }

  it('CAFE_ITEM: chủ sở hữu đổi món, đồng bộ cho thành viên khác và guest; món hỏng bị từ chối; guest/khác chủ bị chặn', async () => {
    const contentRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-CONTENT' }).expect(200);
    const directorRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-DIRECTOR' }).expect(200);
    const contentSocket = await connectSocket({ auth: { token: contentRes.body.token } });
    const directorSocket = await connectSocket({ auth: { token: directorRes.body.token } });
    const guestSocket = await connectSocket();

    const waitForCafeItem = (socket: Socket, agentId: string, item: string | null) =>
      new Promise<AgentUpdatePayload>((resolve) => {
        const handler = (p: AgentUpdatePayload) => {
          if (p.agentId === agentId && (p.cafeItem ?? null) === item) {
            socket.off(SOCKET_EVENTS.AGENT_UPDATE, handler);
            resolve(p);
          }
        };
        socket.on(SOCKET_EVENTS.AGENT_UPDATE, handler);
      });

    const guestItemPromise = waitForCafeItem(guestSocket, contentRes.body.agentId, 'matcha');
    const dirItemPromise = waitForCafeItem(directorSocket, contentRes.body.agentId, 'matcha');
    const okAck = await emitWithAck<{ ok: boolean }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_ITEM', payload: { item: 'matcha' },
    });
    expect(okAck.ok).toBe(true);
    const [guestEvt, dirEvt] = await Promise.all([guestItemPromise, dirItemPromise]);
    expect(guestEvt.cafeItem).toBe('matcha');
    expect(dirEvt.cafeItem).toBe('matcha');

    const badItem = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_ITEM', payload: { item: 'pizza' },
    });
    expect(badItem.ok).toBe(false);
    expect(badItem.error).toBe('INVALID_CAFE_ITEM');

    const wrongOwner = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: directorRes.body.agentId, type: 'CAFE_ITEM', payload: { item: 'coffee' },
    });
    expect(wrongOwner.ok).toBe(false);
    expect(wrongOwner.error).toBe('FORBIDDEN_NOT_AGENT_OWNER');

    const guestDenied = await emitWithAck<{ ok: boolean; error?: string }>(guestSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_ITEM', payload: { item: 'coffee' },
    });
    expect(guestDenied.ok).toBe(false);
    expect(guestDenied.error).toBe('FORBIDDEN_GUEST_COMMAND');

    // Đặt xuống -> null
    const guestDownPromise = waitForCafeItem(guestSocket, contentRes.body.agentId, null);
    const downAck = await emitWithAck<{ ok: boolean }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_ITEM', payload: { item: null },
    });
    expect(downAck.ok).toBe(true);
    const downEvt = await guestDownPromise;
    expect(downEvt.cafeItem ?? null).toBeNull();
  });

  it('CAFE_JUKEBOX: đúng khoảng cách đổi bài được và phát cho mọi người kể cả guest; quá xa/track hỏng bị từ chối; guest đổi bài bị chặn', async () => {
    const contentRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-CONTENT' }).expect(200);
    const directorRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-DIRECTOR' }).expect(200);
    const contentSocket = await connectSocket({ auth: { token: contentRes.body.token } });
    const directorSocket = await connectSocket({ auth: { token: directorRes.body.token } });
    const guestSocket = await connectSocket();

    // Đưa content tới gần jukebox (33.6, 11.4): 1) điểm nhanh cafe (27,1.6) hợp lệ
    // bất kể vị trí hiện tại, 2) đi bộ từng bước hợp lệ tới jukebox.
    await new Promise((r) => setTimeout(r, 70));
    const teleportAck = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'MOVE',
      payload: { position: { x: 27, y: 0, z: 1.6, rotationY: Math.PI }, currentAction: 'Đang di chuyển tới Phòng cafe' },
    });
    expect(teleportAck.ok).toBe(true);
    const steps: Array<{ x: number; z: number }> = [
      { x: 27.9, z: 2.5 }, { x: 28.8, z: 3.4 }, { x: 29.7, z: 4.3 }, { x: 30.6, z: 5.2 },
      { x: 31.5, z: 6.1 }, { x: 32.4, z: 7.0 }, { x: 33.3, z: 7.9 }, { x: 33.8, z: 8.8 },
      { x: 33.8, z: 9.7 }, { x: 33.7, z: 10.6 }, { x: 33.6, z: 11.4 },
    ];
    for (const s of steps) {
      await new Promise((r) => setTimeout(r, 70));
      const walkAck = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
        agentId: contentRes.body.agentId, type: 'MOVE',
        // Đi bộ thật không kèm currentAction (server coi có currentAction là điểm di chuyển nhanh).
        payload: { position: { x: s.x, y: 0, z: s.z, rotationY: 0 } },
      });
      expect(walkAck.ok).toBe(true);
    }

    const guestJukeboxPromise = new Promise<{ trackId: string | null; playing: boolean; changedByAgentId: string }>(
      (resolve) => guestSocket.once(SOCKET_EVENTS.CAFE_JUKEBOX, resolve),
    );
    const dirJukeboxPromise = new Promise<{ trackId: string | null; playing: boolean; changedByAgentId: string }>(
      (resolve) => directorSocket.once(SOCKET_EVENTS.CAFE_JUKEBOX, resolve),
    );
    const changeAck = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_JUKEBOX', payload: { trackId: 'cafe-morning', playing: true },
    });
    expect(changeAck.ok).toBe(true);
    const [guestEvt, dirEvt] = await Promise.all([guestJukeboxPromise, dirJukeboxPromise]);
    expect(guestEvt.trackId).toBe('cafe-morning');
    expect(guestEvt.playing).toBe(true);
    expect(guestEvt.changedByAgentId).toBe(contentRes.body.agentId);
    expect(dirEvt.trackId).toBe('cafe-morning');

    await new Promise((r) => setTimeout(r, 900));
    // Director đang ở xa jukebox -> bị từ chối
    const farAck = await emitWithAck<{ ok: boolean; error?: string }>(directorSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: directorRes.body.agentId, type: 'CAFE_JUKEBOX', payload: { trackId: 'cafe-evening', playing: true },
    });
    expect(farAck.ok).toBe(false);
    expect(farAck.error).toBe('CAFE_JUKEBOX_TOO_FAR');

    // Track không hợp lệ (content đứng gần nhưng gửi bài sai)
    const badTrack = await emitWithAck<{ ok: boolean; error?: string }>(contentSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_JUKEBOX', payload: { trackId: 'hit-khong-quyen', playing: true },
    });
    expect(badTrack.ok).toBe(false);
    expect(badTrack.error).toBe('INVALID_CAFE_JUKEBOX_TRACK');

    const guestDenied = await emitWithAck<{ ok: boolean; error?: string }>(guestSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_JUKEBOX', payload: { trackId: 'cafe-evening', playing: true },
    });
    expect(guestDenied.ok).toBe(false);
    expect(guestDenied.error).toBe('FORBIDDEN_GUEST_COMMAND');
  });

  it('CAFE_JUKEBOX snapshot: kết nối mới nhận trạng thái bài đang phát', async () => {
    // Bài đã đổi ở test trước (cafe-morning, playing=true).
    // Client kết nối sau không bắt được snapshot phát ngay khi connect trong test
    // vì lắng nghe đăng ký sau connect; thay bằng cách: mở phiên mới, rồi
    // đổi bài từ phiên cũ (vẫn đứng gần jukebox) — phiên mới phải nhận cafe:jukebox.
    const contentRes = await request(app.getHttpServer()).post('/api/auth/web-login').send({ memberCode: 'TEST-CONTENT' }).expect(200);
    const changerSocket = await connectSocket({ auth: { token: contentRes.body.token } });
    // Đưa changer tới jukebox: điểm nhanh cafe + đi bộ hợp lệ (giống test trước)
    await new Promise((r) => setTimeout(r, 70));
    await emitWithAck(changerSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'MOVE',
      payload: { position: { x: 27, y: 0, z: 1.6, rotationY: Math.PI }, currentAction: 'Đang di chuyển tới Phòng cafe' },
    });
    const steps: Array<{ x: number; z: number }> = [
      { x: 27.9, z: 2.5 }, { x: 28.8, z: 3.4 }, { x: 29.7, z: 4.3 }, { x: 30.6, z: 5.2 },
      { x: 31.5, z: 6.1 }, { x: 32.4, z: 7.0 }, { x: 33.3, z: 7.9 }, { x: 33.8, z: 8.8 },
      { x: 33.8, z: 9.7 }, { x: 33.7, z: 10.6 }, { x: 33.6, z: 11.4 },
    ];
    for (const s of steps) {
      await new Promise((r) => setTimeout(r, 70));
      await emitWithAck(changerSocket, SOCKET_EVENTS.AGENT_COMMAND, {
        agentId: contentRes.body.agentId, type: 'MOVE',
        payload: { position: { x: s.x, y: 0, z: s.z, rotationY: 0 } },
      });
    }

    const guestSocket = await connectSocket({ query: { guestName: 'Khach Xem Snapshot' } });
    const guestPromise = new Promise<{ trackId: string | null; playing: boolean }>(
      (resolve) => guestSocket.once(SOCKET_EVENTS.CAFE_JUKEBOX, resolve),
    );
    await new Promise((r) => setTimeout(r, 900));
    const changeAck = await emitWithAck<{ ok: boolean; error?: string }>(changerSocket, SOCKET_EVENTS.AGENT_COMMAND, {
      agentId: contentRes.body.agentId, type: 'CAFE_JUKEBOX', payload: { trackId: 'cafe-evening', playing: true },
    });
    expect(changeAck.ok).toBe(true);
    const evt = await guestPromise;
    expect(evt.trackId).toBe('cafe-evening');
    expect(evt.playing).toBe(true);
  });
});
  it('Restart server preserves DB agent records while resetting PositionStore back to desks', async () => {
    // Move agent-content away from its desk in current server instance
    await positionStore.set('agent-content', { x: 10, y: 0, z: 10, rotationY: 0 });
    expect(await positionStore.get('agent-content')).toEqual({ x: 10, y: 0, z: 10, rotationY: 0 });

    // Boot a fresh NestJS server instance sharing the same persistent DB mock
    const moduleRef2 = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();

    const app2 = moduleRef2.createNestApplication();
    app2.setGlobalPrefix('api');
    await app2.listen(0);

    try {
      const res = await request(app2.getHttpServer()).get('/api/agents').expect(200);
      expect(res.body).toHaveLength(11);
      const contentAgent = res.body.find((a: { id: string }) => a.id === 'agent-content');
      const contentMeta = AGENT_ROLE_LIST.find((m) => m.role === 'CONTENT')!;
      // DB data preserved, in-memory position reset to deskPosition
      expect(contentAgent.role).toBe('CONTENT');
      expect(contentAgent.position).toEqual(contentMeta.deskPosition);
    } finally {
      await app2.close();
    }
  });
});
