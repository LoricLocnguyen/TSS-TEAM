import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { MemberAuthGuard } from './member-auth.guard';

@Global()
@Module({
  controllers: [AuthController],
  providers: [AuthService, MemberAuthGuard],
  exports: [AuthService, MemberAuthGuard],
})
export class AuthModule {}
