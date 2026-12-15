import { Body, Controller, Headers, HttpCode, HttpStatus, Post, Res } from '@nestjs/common';
import { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { AgentsService } from '../agents/agents.service';
import { OfficeGateway } from '../realtime/office.gateway';
import { PrismaService } from '../prisma/prisma.service';
import { SOCKET_ROOMS, SOCKET_EVENTS, ChatMessagePayload } from '@clb/shared';

interface BridgeSayDto {
  agentCode: string;
  text: string;
}

@Controller('bridge')
export class BridgeController {
  constructor(
    private readonly configService: ConfigService,
    private readonly agentsService: AgentsService,
    private readonly gateway: OfficeGateway,
    private readonly prisma: PrismaService,
  ) {}

  @Post('say')
  async say(@Body() body: BridgeSayDto, @Headers('x-bridge-secret') secretHeader?: string, @Res() res?: Response) {
    // Xác thực secret
    const expectedSecret = this.configService.get<string>('BRIDGE_SECRET');
    if (!expectedSecret) {
      return res?.status(500).json({ ok: false, error: 'BRIDGE_SECRET not configured on server' });
    }
    const providedSecret = (secretHeader || '').trim();
    if (providedSecret !== expectedSecret) {
      return res?.status(HttpStatus.UNAUTHORIZED).json({ ok: false, error: 'Invalid bridge secret' });
    }

    // Validate input
    const agentCode = (body?.agentCode || '').trim().toUpperCase();
    const text = (body?.text || '').trim();

    if (!agentCode) {
      return res?.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'agentCode is required' });
    }
    if (!text) {
      return res?.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'text is required' });
    }
    if (text.length > 1000) {
      return res?.status(HttpStatus.BAD_REQUEST).json({ ok: false, error: 'text too long (max 1000 chars)' });
    }

    // Find agent by role
    const agent = await this.agentsService.findByRole(agentCode);
    if (!agent) {
      return res?.status(HttpStatus.NOT_FOUND).json({ ok: false, error: `Agent not found for code: ${agentCode}` });
    }

    // Save chat message to DB (public message, toAgentId = null)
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

    // Broadcast via gateway (public chat to all rooms)
    const payload: ChatMessagePayload = {
      fromAgentId: agent.id,
      toAgentId: null,
      content: text,
    };
    this.gateway.broadcastChatMessage(payload);

    // Broadcast agent action for public chat
    this.gateway.broadcastAgentAction({
      agentId: agent.id,
      anim: 'Talking',
      text,
    });

    return res?.status(HttpStatus.OK).json({
      ok: true,
      messageId: chatMessage.id,
      agent: { id: agent.id, role: agent.role, displayName: agent.realUserName },
      text,
      timestamp: chatMessage.createdAt,
    });
  }
}