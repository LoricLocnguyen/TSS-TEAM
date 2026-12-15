import {
  Body,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async handleWebhook(
    @Headers('x-telegram-bot-api-secret-token') secretHeader: string | undefined,
    @Body() update: Record<string, unknown>,
  ) {
    const expected = process.env.TELEGRAM_WEBHOOK_SECRET || 'clb-telegram-webhook-secret-change-in-prod';
    if (!secretHeader || secretHeader !== expected) {
      throw new UnauthorizedException('Invalid Telegram webhook secret token');
    }

    await this.telegramService.handleWebhookUpdate(update);

    return {
      ok: true,
      received: Boolean(update && Object.keys(update).length > 0),
    };
  }
}
