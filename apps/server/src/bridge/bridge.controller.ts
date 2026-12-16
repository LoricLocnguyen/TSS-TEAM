import { Body, Controller, Headers, HttpCode, HttpStatus, Logger, Post, Req, Res } from '@nestjs/common';
import { Response, Request } from 'express';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { AgentsService } from '../agents/agents.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { ChatMessagePayload } from '@clb/shared';
import { AuditService } from '../audit/audit.service';

interface BridgeSayDto {
  agentCode: string;
  text: string;
}

function safeEqualSecret(provided: string, expected: string): boolean {
  // Băm trước để hai chuỗi cùng độ dài, rồi so sánh thời gian hằng.
  const a = crypto.createHash('sha256').update(provided || '', 'utf8').digest();
  const b = crypto.createHash('sha256').update(expected || '', 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

@Controller('bridge')
export class BridgeController {
  private readonly logger = new Logger(BridgeController.name);
  private readonly rateBuckets = new Map<string, number[]>();

  constructor(
    private readonly configService: ConfigService,
    private readonly agentsService: AgentsService,
    private readonly gateway: OfficeGateway,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private allowRate(key: string): boolean {
    const rawLimit = Number(process.env.BRIDGE_RATE_LIMIT_PER_MIN || 30);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.floor(rawLimit) : 30;
    const now = Date.now();
    const windowStart = now - 60_000;
    const history = (this.rateBuckets.get(key) || []).filter((t) => t > windowStart);
    if (history.length >= limit) {
      this.rateBuckets.set(key, history);
      return false;
    }
    history.push(now);
    this.rateBuckets.set(key, history);
    return true;
  }

  @Post('say')
  @HttpCode(HttpStatus.OK)
  async say(
    @Body() body: BridgeSayDto,
    @Headers('x-bridge-secret') secretHeader: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const ip = String((req.headers['x-forwarded-for'] as string | undefined) || req.ip || 'unknown').split(',')[0].trim();
    if (!this.allowRate(`ip:${ip}`)) {
      this.logger.warn(`[Bridge] Từ chối do vượt rate limit (ip=${ip})`);
      return res.status(HttpStatus.TOO_MANY_REQUESTS).json({ ok: false, error: 'RATE_LIMITED' });
    }

    const expectedSecret = this.configService.get<string>('BRIDGE_SECRET');
    if (!expectedSecret) {
      return res.status(500).json({ ok: false, error: 'BRIDGE_SECRET not configured on server' });
    }
    const providedSecret = (secretHeader || '').trim();
    if (!safeEqualSecret(providedSecret, expectedSecret)) {
      // Log thất bại đã che secret: chỉ ghi độ dài và IP, không ghi giá trị.
      this.logger.warn(`[Bridge] Sai x-bridge-secret (providedLen=${providedSecret.length}, ip=${ip})`);
      await this.audit.log({
        action: 'bridge.say.unauthorized',
        targetType: 'bridge',
        metadata: { ip, providedLength: providedSecret.length },
      });
      return res.status(HttpStatus.UNAUTHORIZED).json({ ok: false, error: 'Invalid bridge secret' });
    }

    const agentCode = (body?.agentCode || '').trim().toUpperCase();
    const text = (body?.text || '').trim();

    if (!agentCode) {
      return res.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'agentCode is required' });
    }
    if (!text) {
      return res.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'text is required' });
    }
    if (text.length > 1000) {
      return res.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'text too long (max 1000 chars)' });
    }

    const agent = await this.agentsService.findByRole(agentCode);
    if (!agent) {
      return res.status(HttpStatus.NOT_FOUND).json({ ok: false, error: `Agent not found for code: ${agentCode}` });
    }

    const chatMessage = await this.prisma.chatMessage.create({
      data: {
        senderAgentId: agent.id,
        targetAgentId: null,
        content: text,
      },
      include: {
        senderAgent: { select: { id: true, role: true, realUserName: true } },
      },
    });

    const payload: ChatMessagePayload = {
      fromAgentId: agent.id,
      toAgentId: null,
      content: text,
    };
    this.gateway.broadcastChatMessage(payload);
    this.gateway.broadcastAgentAction({
      agentId: agent.id,
      anim: 'Talking',
      text,
    });

    return res.status(HttpStatus.OK).json({
      ok: true,
      messageId: chatMessage.id,
      agent: { id: agent.id, role: agent.role, displayName: agent.realUserName },
      text,
      timestamp: chatMessage.createdAt,
    });
  }
}
