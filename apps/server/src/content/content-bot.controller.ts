import { Body, Controller, Get, Headers, Param, Post, Query } from '@nestjs/common';
import { ContentBotService } from './content-bot.service';

@Controller('content-bot')
export class ContentBotController {
  constructor(private readonly bot: ContentBotService) {}

  private chatFromHeader(header?: string): string {
    return String(header || '').trim();
  }

  @Post('brief')
  brief(
    @Headers('x-bridge-secret') secret: string | undefined,
    @Headers('x-telegram-chat-id') chatHeader: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    const chatId = body?.chatId ?? this.chatFromHeader(chatHeader);
    this.bot.assertAuthorized(secret, chatId, 'brief');
    return this.bot.brief(body || {});
  }

  @Post('approve')
  approve(
    @Headers('x-bridge-secret') secret: string | undefined,
    @Headers('x-telegram-chat-id') chatHeader: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    const chatId = body?.chatId ?? this.chatFromHeader(chatHeader);
    this.bot.assertAuthorized(secret, chatId, 'approve');
    return this.bot.approve(body || {});
  }

  @Post('reject')
  reject(
    @Headers('x-bridge-secret') secret: string | undefined,
    @Headers('x-telegram-chat-id') chatHeader: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    const chatId = body?.chatId ?? this.chatFromHeader(chatHeader);
    this.bot.assertAuthorized(secret, chatId, 'reject');
    return this.bot.reject(body || {});
  }

  @Get('run/:runId')
  status(
    @Headers('x-bridge-secret') secret: string | undefined,
    @Headers('x-telegram-chat-id') chatHeader: string | undefined,
    @Param('runId') runId: string,
    @Query('telegramUserId') telegramUserId?: string,
  ) {
    const chatId = this.chatFromHeader(chatHeader);
    this.bot.assertAuthorized(secret, chatId, 'status');
    return this.bot.status(runId, telegramUserId);
  }

  @Get('budget')
  budget(
    @Headers('x-bridge-secret') secret: string | undefined,
    @Headers('x-telegram-chat-id') chatHeader: string | undefined,
    @Query('telegramUserId') telegramUserId?: string,
  ) {
    const chatId = this.chatFromHeader(chatHeader);
    this.bot.assertAuthorized(secret, chatId, 'budget');
    return this.bot.budgetInfo(telegramUserId);
  }
}
