import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import {
  AGENT_ROLE_BY_KEY,
  AGENT_ROLE_LIST,
  AgentActionPayload,
  AgentAnim,
  AgentCommandPayload,
  AgentBubblePayload,
  AgentEmotePayload,
  AgentRole,
  AgentStatus,
  AgentUpdatePayload,
  CAFE_ITEM_TYPES,
  CafeItem,
  CAFE_JUKEBOX,
  CAFE_JUKEBOX_COOLDOWN_MS,
  CafeJukeboxPayload,
  CAFE_JUKEBOX_RADIUS,
  CAFE_JUKEBOX_TRACK_IDS,
  CAFE_POSES,
  CAFE_SEATS,
  CafePose,
  ChatMessagePayload,
  CHAT_BUBBLE_MAX_CHARS,
  EMOTES,
  EMOTE_COOLDOWN_MS,
  EMOTE_DURATION_MS,
  EmoteType,
  GUEST_REACTION_LIMIT_PER_SEC,
  GuestCommentPayload,
  GuestJoinPayload,
  GuestReactionPayload,
  FLOOR_BOUNDS,
  POSITION_BOUNDS_MARGIN,
  POSITION_MAX_SPEED,
  POSITION_RELAY_MAX_HZ,
  POSITION_SPEED_TOLERANCE,
  QUICK_MOVE_POINTS,
  QUICK_MOVE_TOLERANCE,
  PipelineHandoffPayload,
  PipelineUpdatePayload,
  ReactionType,
  SOCKET_EVENTS,
  SOCKET_ROOMS,
  SystemNotifyPayload,
  Vector3Position,
} from '@clb/shared';
import { AuthService } from '../auth/auth.service';
import { AgentsService } from '../agents/agents.service';
import { InternalEventsService } from '../events/internal-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { IPositionStore, POSITION_STORE } from '../positions/position.store';
import { REDIS_PUB_CLIENT, REDIS_SUB_CLIENT, RedisModule } from '../redis/redis.module';
import { socketCorsOrigin } from '../common/cors';

interface MemberSession {
  kind: 'member';
  agentId: string;
  role: AgentRole;
}

interface GuestSession {
  kind: 'guest';
  guestSession: string;
  guestName: string;
}

type SocketSession = MemberSession | GuestSession;

const BASIC_PROFANITY_PATTERN =
  /(^|[^\p{L}\p{N}_])(dm|đm|dit|địt|vcl|vl|cc|clm|đéo|deo)(?=$|[^\p{L}\p{N}_])/giu;

@Injectable()
@WebSocketGateway({
  cors: {
    origin: socketCorsOrigin,
    credentials: true,
  },
})
export class OfficeGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(OfficeGateway.name);
  private readonly sessions = new Map<string, SocketSession>();
  private readonly agentSockets = new Map<string, Set<string>>();
  private readonly lastMoveRelayAt = new Map<string, number>();
  /** Vị trí cuối cùng server đã chấp nhận khi đi bộ (chống teleport). */
  private readonly lastWalkPosition = new Map<string, { x: number; z: number; at: number }>();
  /** Tư thế cafe đang giữ (ngồi / sofa / cầm ly) để phát kèm mọi agent:update. */
  private readonly cafePoseByAgent = new Map<string, { pose: CafePose; seatId: string | null }>();
  /** Ghế -> agent đang ngồi, để không cho hai người ngồi cùng một ghế. */
  private readonly seatOwner = new Map<string, string>();
  private readonly guestRateTimestamps = new Map<string, number[]>();
  /** Mốc emote hợp lệ cuối cùng của từng agent để chống spam (Phần 6.1). */
  private readonly lastEmoteAt = new Map<string, number>();
  /** Món đang cầm trên tay của từng agent (Phần 6.2). Tách khỏi tư thế ngồi để ngồi vẫn cầm được. */
  private readonly cafeItemByAgent = new Map<string, CafeItem>();
  /** Trạng thái jukebox hiện tại của cafe (Phần 6.2). */
  private jukeboxState: CafeJukeboxPayload = {
    trackId: null,
    playing: false,
    startedAt: 0,
    changedByAgentId: null,
  };
  private lastJukeboxAt = 0;

  constructor(
    private readonly authService: AuthService,
    private readonly agentsService: AgentsService,
    private readonly prisma: PrismaService,
    private readonly internalEvents: InternalEventsService,
    @Inject(POSITION_STORE) private readonly positionStore: IPositionStore,
    @Inject(REDIS_PUB_CLIENT) private readonly redisPubClient: any,
    @Inject(REDIS_SUB_CLIENT) private readonly redisSubClient: any,
  ) {
    // Listen for agent offline events (after grace period)
    this.agentsService.on('agent.offline', (payload: any) => {
      this.broadcastAgentUpdate({
        agentId: payload.id,
        status: AgentStatus.OFFLINE,
        currentAction: payload.currentAction,
        position: payload.position,
      });
    });
  }

  async onModuleInit(): Promise<void> {
    // Initialize Redis adapter for multi-instance support
    if (this.redisPubClient && this.redisSubClient) {
      try {
        this.server.adapter(createAdapter(this.redisPubClient, this.redisSubClient));
        this.logger.log('[Socket.io] Redis adapter initialized for multi-instance support');
      } catch (err) {
        this.logger.warn('[Socket.io] Failed to initialize Redis adapter, running in standalone mode:', err instanceof Error ? err.message : 'Unknown error');
      }
    } else {
      this.logger.log('[Socket.io] Redis clients not available, running in standalone mode');
    }
  }

  async handleConnection(client: Socket): Promise<void> {
    const rawToken =
      (client.handshake.auth?.token as string | undefined) ||
      (client.handshake.query?.token as string | undefined) ||
      client.handshake.headers?.authorization;

    const decoded = this.authService.verifyToken(rawToken);
    if (decoded) {
      const session: MemberSession = {
        kind: 'member',
        agentId: decoded.sub,
        role: decoded.role,
      };
      this.sessions.set(client.id, session);
      await client.join(SOCKET_ROOMS.AGENTS);
      if (session.role === AgentRole.DIRECTOR) {
        await client.join(SOCKET_ROOMS.DIRECTORS);
      }

      let sockets = this.agentSockets.get(decoded.sub);
      if (!sockets) {
        sockets = new Set<string>();
        this.agentSockets.set(decoded.sub, sockets);
      }
      const wasOffline = sockets.size === 0;
      sockets.add(client.id);

      if (wasOffline) {
        const updated = await this.agentsService.markOnlinePresence(decoded.sub);
        if (updated) {
          this.broadcastAgentUpdate({
            agentId: updated.id,
            status: updated.status as unknown as AgentStatus,
            currentAction: updated.currentAction,
            position: updated.position,
          });
        }
      }
      await this.sendCafePoseSnapshot(client);
      client.emit(SOCKET_EVENTS.CAFE_JUKEBOX, this.jukeboxState);
      return;
    }

    const guestNameRaw = this.sanitizeGuestName(client.handshake.query?.guestName as string | undefined);
    const impersonated = guestNameRaw ? await this.findImpersonatedNameMatch(guestNameRaw) : null;
    const guestSession: GuestSession = {
      kind: 'guest',
      guestSession: `guest_${client.id}`,
      guestName: !impersonated && guestNameRaw ? guestNameRaw : `Khách #${client.id.slice(0, 4)}`,
    };
    this.sessions.set(client.id, guestSession);
    await client.join(SOCKET_ROOMS.GUESTS);
    await this.sendCafePoseSnapshot(client);
    client.emit(SOCKET_EVENTS.CAFE_JUKEBOX, this.jukeboxState);
  }

  /**
   * Người mới vào (thành viên hoặc khách) nhận ngay tư thế cafe đang có,
   * không phải chờ ai đó đổi tư thế mới thấy.
   */
  private async sendCafePoseSnapshot(client: Socket): Promise<void> {
    if (this.cafePoseByAgent.size === 0) return;
    for (const [agentId, pose] of this.cafePoseByAgent) {
      const agent = await this.agentsService.findById(agentId).catch(() => null);
      if (!agent) continue;
      client.emit(SOCKET_EVENTS.AGENT_UPDATE, {
        agentId,
        status: agent.status as unknown as AgentStatus,
        currentAction: agent.currentAction,
        cafePose: pose.pose,
        cafeSeatId: pose.seatId,
        cafeItem: this.cafeItemByAgent.get(agentId) ?? null,
      } satisfies AgentUpdatePayload);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const session = this.sessions.get(client.id);
    this.sessions.delete(client.id);
    if (!session) return;

    if (session.kind === 'guest') {
      this.guestRateTimestamps.delete(session.guestSession);
      return;
    }

    const sockets = this.agentSockets.get(session.agentId);
    if (sockets) {
      sockets.delete(client.id);
      if (sockets.size === 0) {
        this.agentSockets.delete(session.agentId);
        // Ngắt kết nối: nhả ghế và bỏ tư thế để không giữ ghế ảo cho người khác.
        this.releaseSeat(session.agentId);
        this.cafePoseByAgent.delete(session.agentId);
        this.cafeItemByAgent.delete(session.agentId);
        const updated = await this.agentsService.markOfflinePresence(session.agentId);
        if (updated) {
          this.broadcastAgentUpdate({
            agentId: updated.id,
            status: AgentStatus.OFFLINE,
            currentAction: updated.currentAction,
            position: updated.position,
          });
        }
      }
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.GUEST_JOIN)
  async handleGuestJoin(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: GuestJoinPayload,
  ) {
    const existing = this.sessions.get(client.id);
    if (existing && existing.kind === 'member') {
      return { ok: false, error: 'ALREADY_AUTHENTICATED_MEMBER' };
    }

    const requestedName = this.sanitizeGuestName(payload?.guestName);
    if (requestedName) {
      const matched = await this.findImpersonatedNameMatch(requestedName);
      if (matched) {
        return {
          ok: false,
          error: 'GUEST_NAME_IMPERSONATION',
          message: `Tên hiển thị không được trùng hoặc chứa tên vai trò/thành viên CLB ("${matched}"). Vui lòng chọn tên khác.`,
        };
      }
    }

    const guestName =
      requestedName ||
      (existing?.kind === 'guest' ? existing.guestName : `Khách #${client.id.slice(0, 4)}`);

    const session: GuestSession = {
      kind: 'guest',
      guestSession: existing?.kind === 'guest' ? existing.guestSession : `guest_${client.id}`,
      guestName,
    };
    this.sessions.set(client.id, session);
    await client.join(SOCKET_ROOMS.GUESTS);

    return {
      ok: true,
      guestSession: session.guestSession,
      guestName: session.guestName,
    };
  }

  @SubscribeMessage(SOCKET_EVENTS.AGENT_COMMAND)
  async handleAgentCommand(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: AgentCommandPayload,
  ) {
    const session = this.sessions.get(client.id);

    // Quy tắc 4 (Phần 0): Khách không bao giờ điều khiển được agent
    if (!session || session.kind !== 'member') {
      return { ok: false, error: 'FORBIDDEN_GUEST_COMMAND' };
    }

    if (!data || !data.agentId || data.agentId !== session.agentId) {
      return { ok: false, error: 'FORBIDDEN_NOT_AGENT_OWNER' };
    }

    const agent = await this.agentsService.findById(data.agentId);
    if (!agent) {
      return { ok: false, error: 'AGENT_NOT_FOUND' };
    }

    const payload = data.payload || {};

    switch (data.type) {
      case 'MOVE': {
        const now = Date.now();
        const minIntervalMs = Math.floor(1000 / POSITION_RELAY_MAX_HZ);
        const prev = this.lastMoveRelayAt.get(agent.id) || 0;
        if (now - prev < minIntervalMs) {
          return { ok: false, error: 'POSITION_RATE_THROTTLED' };
        }

        const rawPos = (payload.position as Partial<Vector3Position>) || (payload as Partial<Vector3Position>);
        const next = {
          x: Number(rawPos.x ?? agent.position.x),
          y: Number(rawPos.y ?? agent.position.y),
          z: Number(rawPos.z ?? agent.position.z),
          rotationY: rawPos.rotationY !== undefined ? Number(rawPos.rotationY) : agent.position.rotationY,
        };

        // 1) Tọa độ phải là số hữu hạn và nằm trong mặt bằng.
        if (!Number.isFinite(next.x) || !Number.isFinite(next.z) || !Number.isFinite(next.y)) {
          this.logRejectedMove(agent.id, 'POSITION_INVALID_NUMBER');
          return { ok: false, error: 'POSITION_INVALID_NUMBER' };
        }
        const insideFloor =
          next.x >= FLOOR_BOUNDS.minX + POSITION_BOUNDS_MARGIN &&
          next.x <= FLOOR_BOUNDS.maxX - POSITION_BOUNDS_MARGIN &&
          next.z >= FLOOR_BOUNDS.minZ + POSITION_BOUNDS_MARGIN &&
          next.z <= FLOOR_BOUNDS.maxZ - POSITION_BOUNDS_MARGIN &&
          next.y >= -0.5 &&
          next.y <= 3;
        if (!insideFloor) {
          this.logRejectedMove(agent.id, 'POSITION_OUT_OF_BOUNDS');
          return { ok: false, error: 'POSITION_OUT_OF_BOUNDS' };
        }

        // 2) Tur the cafe (Part 4): valid pose only; a seat must exist and be free.
        let cafePose: CafePose | null | undefined;
        let cafeSeatId: string | null = null;
        if (payload.cafePose !== undefined) {
          const rawPose = payload.cafePose;
          if (rawPose === null) {
            cafePose = null;
          } else if (typeof rawPose === 'string' && (CAFE_POSES as string[]).includes(rawPose)) {
            cafePose = rawPose === 'cup' ? null : (rawPose as CafePose);
          } else {
            this.logRejectedMove(agent.id, 'INVALID_CAFE_POSE');
            return { ok: false, error: 'INVALID_CAFE_POSE' };
          }

          if (cafePose === 'sit') {
            const seatId = typeof payload.cafeSeatId === 'string' ? payload.cafeSeatId : '';
            const seat = CAFE_SEATS.find((s) => s.id === seatId);
            if (!seat) {
              this.logRejectedMove(agent.id, 'INVALID_CAFE_SEAT');
              return { ok: false, error: 'INVALID_CAFE_SEAT' };
            }
            if (Math.hypot(next.x - seat.x, next.z - seat.z) > 0.6) {
              this.logRejectedMove(agent.id, 'CAFE_SEAT_POSITION_MISMATCH');
              return { ok: false, error: 'CAFE_SEAT_POSITION_MISMATCH' };
            }
            const owner = this.seatOwner.get(seatId);
            if (owner && owner !== agent.id) {
              this.logRejectedMove(agent.id, 'CAFE_SEAT_TAKEN');
              return { ok: false, error: 'CAFE_SEAT_TAKEN' };
            }
            cafeSeatId = seatId;
          }
        }

        // 3) Gói tin có currentAction (nút bấm) hoặc tư thế cafe -> chỉ nhận điểm tới có thật.
        const isQuickMove =
          (typeof payload.currentAction === 'string' && payload.currentAction.trim().length > 0) ||
          cafePose !== undefined;
        if (isQuickMove && !this.isAllowedQuickMove(agent.role as unknown as AgentRole, next)) {
          this.logRejectedMove(agent.id, 'POSITION_TELEPORT_REJECTED');
          return { ok: false, error: 'POSITION_TELEPORT_REJECTED' };
        }

        // 4) Gói tin đi bộ liên tục -> không cho nhảy xa hơn tốc độ tối đa.
        if (!isQuickMove) {
          const lastWalk = this.lastWalkPosition.get(agent.id);
          if (lastWalk) {
            const dtSec = Math.max(0.016, (now - lastWalk.at) / 1000);
            const travelled = Math.hypot(next.x - lastWalk.x, next.z - lastWalk.z);
            if (travelled > POSITION_MAX_SPEED * dtSec + POSITION_SPEED_TOLERANCE) {
              this.logRejectedMove(agent.id, 'POSITION_SPEED_REJECTED');
              return { ok: false, error: 'POSITION_SPEED_REJECTED' };
            }
          }
        }

        this.lastMoveRelayAt.set(agent.id, now);
        this.lastWalkPosition.set(agent.id, { x: next.x, z: next.z, at: now });

        // Ghi nhận tư thế cafe: nhả ghế cũ trước, rồi giữ ghế mới nếu có.
        if (cafePose !== undefined) {
          this.releaseSeat(agent.id);
          if (cafePose === null) {
            this.cafePoseByAgent.delete(agent.id);
          } else {
            this.cafePoseByAgent.set(agent.id, { pose: cafePose, seatId: cafeSeatId });
            if (cafeSeatId) this.seatOwner.set(cafeSeatId, agent.id);
          }
        }

        const nextPos = await this.positionStore.set(agent.id, next);

        const currentAction =
          typeof payload.currentAction === 'string' && payload.currentAction.trim()
            ? payload.currentAction.trim()
            : agent.currentAction;

        // Tọa độ KHÔNG ghi vào PostgreSQL, chỉ phát realtime
        this.broadcastAgentUpdate({
          agentId: agent.id,
          status: agent.status as unknown as AgentStatus,
          currentAction,
          position: nextPos,
        });
        return { ok: true, position: nextPos };
      }

      case 'CAFE_ITEM': {
        const rawItem = payload.item;
        if (rawItem === null || rawItem === undefined || rawItem === '') {
          this.cafeItemByAgent.delete(agent.id);
        } else if (typeof rawItem === 'string' && (CAFE_ITEM_TYPES as string[]).includes(rawItem)) {
          this.cafeItemByAgent.set(agent.id, rawItem as CafeItem);
        } else {
          return { ok: false, error: 'INVALID_CAFE_ITEM' };
        }
        const currentItem = this.cafeItemByAgent.get(agent.id) ?? null;
        const currentPos = await this.positionStore.ensureDefault(
          agent.id,
          agent.role as unknown as AgentRole,
        );
        this.broadcastAgentUpdate({
          agentId: agent.id,
          status: agent.status as unknown as AgentStatus,
          currentAction: agent.currentAction,
          position: currentPos,
        });
        return { ok: true, item: currentItem };
      }

      case 'CAFE_JUKEBOX': {
        const now = Date.now();
        if (now - this.lastJukeboxAt < CAFE_JUKEBOX_COOLDOWN_MS) {
          return { ok: false, error: 'CAFE_JUKEBOX_COOLDOWN' };
        }
        const trackId = typeof payload.trackId === 'string' ? payload.trackId : '';
        const playing = payload.playing === true;
        if (playing && !CAFE_JUKEBOX_TRACK_IDS.includes(trackId)) {
          return { ok: false, error: 'INVALID_CAFE_JUKEBOX_TRACK' };
        }
        const myPos = await this.positionStore.get(agent.id);
        if (!myPos || Math.hypot(myPos.x - CAFE_JUKEBOX.x, myPos.z - CAFE_JUKEBOX.z) > CAFE_JUKEBOX_RADIUS) {
          return { ok: false, error: 'CAFE_JUKEBOX_TOO_FAR' };
        }
        this.lastJukeboxAt = now;
        this.jukeboxState = {
          trackId: playing ? trackId : null,
          playing,
          startedAt: now,
          changedByAgentId: agent.id,
        };
        this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.CAFE_JUKEBOX, this.jukeboxState);
        return { ok: true, jukebox: this.jukeboxState };
      }

      case 'STATUS': {
        const status = payload.status as AgentStatus;
        if (!Object.values(AgentStatus).includes(status)) {
          return { ok: false, error: 'INVALID_STATUS' };
        }
        const actionText =
          typeof payload.currentAction === 'string' && payload.currentAction.trim()
            ? payload.currentAction.trim()
            : this.defaultActionForStatus(status);

        const updated = await this.agentsService.updateStatus(agent.id, status, actionText);
        const pos = await this.positionStore.ensureDefault(
          agent.id,
          agent.role as unknown as AgentRole,
        );

        this.broadcastAgentUpdate({
          agentId: updated.id,
          status: updated.status as unknown as AgentStatus,
          currentAction: updated.currentAction,
          position: pos,
        });
        return { ok: true, status: updated.status };
      }

      case 'CHAT': {
        const content = typeof payload.content === 'string' ? payload.content.trim().slice(0, 500) : '';
        if (!content) {
          return { ok: false, error: 'EMPTY_CHAT_CONTENT' };
        }
        const toAgentId =
          typeof payload.toAgentId === 'string' && payload.toAgentId.trim()
            ? payload.toAgentId.trim()
            : null;

        await this.prisma.chatMessage.create({
          data: {
            senderAgentId: agent.id,
            targetAgentId: toAgentId,
            content,
          },
        });

        this.sendChatBubble(agent.id, toAgentId, content);
        this.broadcastChatMessage({
          fromAgentId: agent.id,
          toAgentId,
          content,
        });
        if (toAgentId === null) {
          // Bong bóng chat gần đã mang đoạn cắt ngắn; không gửi lại toàn bộ nội dung qua agent:action.
          this.broadcastAgentAction({
            agentId: agent.id,
            anim: 'Talking',
          });
        } else {
          // Tin riêng: chỉ người gửi và người nhận giữ trạng thái Talking, không gửi nội dung cho phòng.
          this.emitToAgentSockets(agent.id, SOCKET_EVENTS.AGENT_ACTION, {
            agentId: agent.id,
            anim: 'Talking',
          } satisfies AgentActionPayload);
          this.emitToAgentSockets(toAgentId, SOCKET_EVENTS.AGENT_ACTION, {
            agentId: agent.id,
            anim: 'Talking',
          } satisfies AgentActionPayload);
        }
        return { ok: true };
      }

      case 'ACTION': {
        const validAnims: AgentAnim[] = ['Typing', 'Walking', 'Talking', 'Sitting'];
        const anim: AgentAnim = validAnims.includes(payload.anim as AgentAnim)
          ? (payload.anim as AgentAnim)
          : 'Talking';
        const text = typeof payload.text === 'string' ? payload.text.trim().slice(0, 200) : undefined;

        if (text) {
          await this.agentsService.touchAction(agent.id, text);
        }

        this.broadcastAgentAction({
          agentId: agent.id,
          anim,
          ...(text ? { text } : {}),
        });
        return { ok: true };
      }

      case 'EMOTE': {
        const emote = payload.emote as EmoteType;
        if (!EMOTES.includes(emote)) {
          return { ok: false, error: 'INVALID_EMOTE' };
        }
        const now = Date.now();
        const lastEmote = this.lastEmoteAt.get(agent.id) || 0;
        if (now - lastEmote < EMOTE_COOLDOWN_MS) {
          return { ok: false, error: 'EMOTE_COOLDOWN' };
        }
        this.lastEmoteAt.set(agent.id, now);
        const out: AgentEmotePayload = {
          agentId: agent.id,
          emote,
          startedAt: now,
          durationMs: EMOTE_DURATION_MS,
        };
        this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.AGENT_EMOTE, out);
        return { ok: true };
      }

      default:
        return { ok: false, error: 'UNKNOWN_COMMAND_TYPE' };
    }
  }

  @SubscribeMessage(SOCKET_EVENTS.GUEST_REACTION)
  async handleGuestReaction(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: Partial<GuestReactionPayload>,
  ) {
    const session = this.sessions.get(client.id);
    const rateKey = session?.kind === 'guest' ? session.guestSession : `member_${client.id}`;

    if (!this.allowGuestRate(rateKey)) {
      return { ok: false, error: 'RATE_LIMITED' };
    }

    if (!data?.reactionType || !Object.values(ReactionType).includes(data.reactionType)) {
      return { ok: false, error: 'INVALID_REACTION_TYPE' };
    }

    const targetAgentId = data.targetAgentId || null;
    let position: Vector3Position = data.position || { x: 0, y: 0, z: 0 };
    if (targetAgentId) {
      const targetPos = await this.positionStore.get(targetAgentId);
      if (targetPos) position = targetPos;
    }

    await this.prisma.guestInteraction.create({
      data: {
        guestSession: rateKey,
        reactionType: data.reactionType,
        targetAgentId,
        guestName: session?.kind === 'guest' ? session.guestName : 'Thành viên',
      },
    });

    const out: GuestReactionPayload = {
      reactionType: data.reactionType,
      targetAgentId,
      position,
    };
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.GUEST_REACTION, out);
    return { ok: true };
  }

  @SubscribeMessage(SOCKET_EVENTS.GUEST_COMMENT)
  async handleGuestComment(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: Partial<GuestCommentPayload>,
  ) {
    const session = this.sessions.get(client.id);
    const rateKey = session?.kind === 'guest' ? session.guestSession : `member_${client.id}`;

    if (!this.allowGuestRate(rateKey)) {
      return { ok: false, error: 'RATE_LIMITED' };
    }

    const rawContent = typeof data?.content === 'string' ? data.content.trim().slice(0, 200) : '';
    if (!rawContent) {
      return { ok: false, error: 'EMPTY_COMMENT' };
    }

    const content = rawContent.replace(BASIC_PROFANITY_PATTERN, '$1***');
    const filtered = content !== rawContent;
    const requestedGuestName = this.sanitizeGuestName(data?.guestName);
    if (requestedGuestName) {
      const matched = await this.findImpersonatedNameMatch(requestedGuestName);
      if (matched) {
        return {
          ok: false,
          error: 'GUEST_NAME_IMPERSONATION',
          message: `Tên hiển thị không được trùng hoặc chứa tên vai trò/thành viên CLB ("${matched}"). Vui lòng chọn tên khác.`,
        };
      }
    }
    const guestName =
      requestedGuestName ||
      (session?.kind === 'guest' ? session.guestName : 'Khách tham quan');

    await this.prisma.guestInteraction.create({
      data: {
        guestSession: rateKey,
        commentContent: content,
        guestName,
      },
    });

    const out: GuestCommentPayload = { guestName, content };
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.GUEST_COMMENT, out);
    return { ok: true, filtered, content };
  }

  // ---- Internal broadcast helpers (dùng chung cho Phần 2 & Phần 3) ----

  broadcastAgentUpdate(payload: AgentUpdatePayload): void {
    // Luôn gắn tư thế cafe hiện tại để người khác thấy ngồi / cầm ly đúng.
    const cafe = this.cafePoseByAgent.get(payload.agentId);
    const full: AgentUpdatePayload = {
      ...payload,
      cafePose: cafe ? cafe.pose : null,
      cafeSeatId: cafe ? cafe.seatId : null,
      cafeItem: this.cafeItemByAgent.get(payload.agentId) ?? payload.cafeItem ?? null,
    };

    this.server.to(SOCKET_ROOMS.AGENTS).emit(SOCKET_EVENTS.AGENT_UPDATE, full);
    // room:guests gets the short form (Part 0)
    const guestView: AgentUpdatePayload = {
      agentId: full.agentId,
      status: full.status,
      currentAction: full.currentAction,
      ...(full.position ? { position: full.position } : {}),
      cafePose: full.cafePose,
      cafeSeatId: full.cafeSeatId,
      cafeItem: full.cafeItem,
    };
    this.server.to(SOCKET_ROOMS.GUESTS).emit(SOCKET_EVENTS.AGENT_UPDATE, guestView);
  }

  broadcastAgentAction(payload: AgentActionPayload): void {
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.AGENT_ACTION, payload);
  }

  /**
   * Bong bóng thoại ngắn (Phần 6.1): cắt tối đa 80 ký tự.
   * Tin công khai đi tới cả hai phòng; tin riêng chỉ tới socket của người gửi và người nhận.
   * Không ghi log mới, không in nội dung.
   */
  private sendChatBubble(agentId: string, toAgentId: string | null, content: string): void {
    const trimmed = content.trim();
    if (!trimmed) return;
    const text = trimmed.length > CHAT_BUBBLE_MAX_CHARS
      ? `${trimmed.slice(0, CHAT_BUBBLE_MAX_CHARS - 1)}…`
      : trimmed;
    const payload: AgentBubblePayload = {
      agentId,
      text,
      isPrivate: toAgentId !== null,
    };
    if (toAgentId === null) {
      this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.AGENT_BUBBLE, payload);
      return;
    }
    this.emitToAgentSockets(agentId, SOCKET_EVENTS.AGENT_BUBBLE, payload);
    if (toAgentId !== agentId) this.emitToAgentSockets(toAgentId, SOCKET_EVENTS.AGENT_BUBBLE, payload);
  }

  private emitToAgentSockets(agentId: string, event: string, payload: unknown): void {
    const sockets = this.agentSockets.get(agentId);
    if (!sockets) return;
    for (const socketId of sockets) {
      this.server.to(socketId).emit(event, payload);
    }
  }

  broadcastChatMessage(payload: ChatMessagePayload): void {
    if (payload.toAgentId === null || payload.toAgentId === undefined) {
      this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.CHAT_MESSAGE, payload);
    } else {
      // Vá 2: Tin chat riêng tư chỉ phát cho room:agents, không phát tới room:guests
      this.server.to(SOCKET_ROOMS.AGENTS).emit(SOCKET_EVENTS.CHAT_MESSAGE, payload);
    }
    this.internalEvents.emitChatMessage(payload);
  }

  broadcastPipelineUpdate(payload: PipelineUpdatePayload): void {
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.PIPELINE_UPDATE, payload);
  }

  broadcastPipelineHandoff(payload: PipelineHandoffPayload): void {
    this.server.to(SOCKET_ROOMS.AGENTS).emit(SOCKET_EVENTS.PIPELINE_HANDOFF, payload);
    const guestPayload: PipelineHandoffPayload = {
      pipelineId: payload.pipelineId,
      fromAgentId: payload.fromAgentId,
      toAgentId: payload.toAgentId,
      ...(payload.from !== undefined ? { from: payload.from } : {}),
      ...(payload.to !== undefined ? { to: payload.to } : {}),
      stepTitle: payload.stepTitle,
    };
    this.server.to(SOCKET_ROOMS.GUESTS).emit(SOCKET_EVENTS.PIPELINE_HANDOFF, guestPayload);
  }

  // ===== Harness realtime (Vòng 1A): nội bộ theo phòng quyền, guest chỉ nhận tóm tắt công khai =====
  broadcastHarnessRun(payload: { runId: string; agentId: string; status: string; skillKey?: string; changeSetId?: string | null; errorCode?: string | null }): void {
    const internal = { ...payload, errorCode: payload.errorCode ?? null };
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS]).emit(SOCKET_EVENTS.HARNESS_RUN, internal);
    // Tóm tắt công khai cho cả 3 phòng, chỉ có agentId + trạng thái, không nội dung/chi phí.
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.HARNESS_PUBLIC, {
      kind: 'run',
      agentId: payload.agentId,
      status: payload.status,
    });
  }

  broadcastHarnessChangeSet(payload: { changeSetId: string; agentId: string; status: string; riskLevel: string; kind: string }): void {
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS]).emit(SOCKET_EVENTS.HARNESS_CHANGESET, payload);
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.HARNESS_PUBLIC, {
      kind: 'changeset',
      agentId: payload.agentId,
      status: payload.status,
      riskLevel: payload.riskLevel,
    });
  }

  broadcastHarnessApproval(payload: { changeSetId: string; decision: string; approverRole: string; status: string; agentId?: string | null }): void {
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS]).emit(SOCKET_EVENTS.HARNESS_APPROVAL, payload);
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.HARNESS_PUBLIC, {
      kind: 'approval',
      agentId: payload.agentId ?? null,
      status: payload.status,
    });
  }

  broadcastHarnessBudget(payload: { agentId: string; reason?: string | null; status: string }): void {
    // Ngân sách/chi phí là dữ liệu nội bộ: không phát cho guest.
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.DIRECTORS]).emit(SOCKET_EVENTS.HARNESS_BUDGET, payload);
  }

  broadcastSystemNotify(payload: SystemNotifyPayload): void {
    this.server.to([SOCKET_ROOMS.AGENTS, SOCKET_ROOMS.GUESTS]).emit(SOCKET_EVENTS.SYSTEM_NOTIFY, payload);
    this.internalEvents.emitSystemNotify(payload);
  }

  /**
   * Điểm tới nhanh hợp lệ: bàn của chính agent đó, phòng họp, khu nghỉ, phòng cafe,
   * điểm gọi món và các ghế/bệ ngồi trong cafe.
   */
  private isAllowedQuickMove(
    role: AgentRole,
    pos: { x: number; z: number },
  ): boolean {
    const desk = AGENT_ROLE_BY_KEY[role]?.deskPosition;
    const candidates: Array<{ x: number; z: number }> = [
      ...(desk ? [{ x: desk.x, z: desk.z }] : []),
      { x: QUICK_MOVE_POINTS.meeting.x, z: QUICK_MOVE_POINTS.meeting.z },
      { x: QUICK_MOVE_POINTS.lounge.x, z: QUICK_MOVE_POINTS.lounge.z },
      { x: QUICK_MOVE_POINTS.cafe.x, z: QUICK_MOVE_POINTS.cafe.z },
      { x: QUICK_MOVE_POINTS.cafeCounter.x, z: QUICK_MOVE_POINTS.cafeCounter.z },
      ...CAFE_SEATS.map((s) => ({ x: s.x, z: s.z })),
    ];
    return candidates.some(
      (c) => Math.hypot(pos.x - c.x, pos.z - c.z) <= QUICK_MOVE_TOLERANCE,
    );
  }

  /** Nhả ghế agent đang giữ (nếu có). */
  private releaseSeat(agentId: string): void {
    const current = this.cafePoseByAgent.get(agentId);
    if (current?.seatId && this.seatOwner.get(current.seatId) === agentId) {
      this.seatOwner.delete(current.seatId);
    }
  }

  /** Ghi log ngắn khi từ chối tọa độ. Không ghi token hay dữ liệu phiên. */
  private logRejectedMove(agentId: string, reason: string): void {
    this.logger.warn(`[Position] Từ chối cập nhật vị trí của agent ${agentId}: ${reason}`);
  }

  private allowGuestRate(sessionKey: string): boolean {
    const now = Date.now();
    const history = (this.guestRateTimestamps.get(sessionKey) || []).filter(
      (ts) => now - ts < 1000,
    );
    if (history.length >= GUEST_REACTION_LIMIT_PER_SEC) {
      this.guestRateTimestamps.set(sessionKey, history);
      return false;
    }
    history.push(now);
    this.guestRateTimestamps.set(sessionKey, history);
    return true;
  }

  private sanitizeGuestName(name: string | undefined): string {
    if (!name) return '';
    return name.trim().replace(/\s+/g, ' ').slice(0, 30);
  }

  private normalizeForImpersonationCheck(text: string): { lower: string; folded: string } {
    const lower = text.trim().replace(/\s+/g, ' ').toLowerCase();
    const folded = lower
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd');
    return { lower, folded };
  }

  private async findImpersonatedNameMatch(rawName: string): Promise<string | null> {
    const target = this.normalizeForImpersonationCheck(rawName);
    if (!target.lower) return null;

    const forbiddenTerms: string[] = [];
    for (const meta of AGENT_ROLE_LIST) {
      forbiddenTerms.push(meta.displayName);
      forbiddenTerms.push(meta.role);
      if (meta.role.includes('_')) {
        forbiddenTerms.push(meta.role.replace(/_/g, ' '));
        forbiddenTerms.push(meta.role.replace(/_/g, '-'));
      }
    }

    const dbAgents = await this.prisma.agent.findMany({
      select: { realUserName: true },
    });
    for (const ag of dbAgents) {
      if (ag.realUserName && ag.realUserName.trim().length >= 2) {
        forbiddenTerms.push(ag.realUserName.trim());
      }
    }

    for (const term of forbiddenTerms) {
      const norm = this.normalizeForImpersonationCheck(term);
      if (!norm.lower) continue;
      if (target.lower.includes(norm.lower) || target.folded.includes(norm.folded)) {
        return term;
      }
    }
    return null;
  }

  private defaultActionForStatus(status: AgentStatus): string {
    switch (status) {
      case AgentStatus.IDLE:
        return 'Đang rảnh, chờ lệnh';
      case AgentStatus.BUSY:
        return 'Đang tập trung làm việc';
      case AgentStatus.BREAK:
        return 'Đang nghỉ giải lao';
      case AgentStatus.OFFLINE:
        return 'Đã ngoại tuyến';
    }
  }
}
