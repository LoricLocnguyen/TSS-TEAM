import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { AuthService, TelegramAuthData } from './auth.service';

interface WebLoginDto {
  memberCode: string;
}

interface TelegramLoginDto {
  authData: TelegramAuthData;
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('web-login')
  @HttpCode(HttpStatus.OK)
  async webLogin(@Body() body: WebLoginDto) {
    return this.authService.webLogin(body?.memberCode);
  }

  @Post('telegram-login')
  @HttpCode(HttpStatus.OK)
  async telegramLogin(@Body() body: TelegramLoginDto) {
    return this.authService.telegramLogin(body?.authData);
  }
}
