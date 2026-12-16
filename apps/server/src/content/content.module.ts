import { Module } from '@nestjs/common';
import { HarnessModule } from '../harness/harness.module';
import { ContentController } from './content.controller';
import { ContentBotController } from './content-bot.controller';
import { ContentService } from './content.service';
import { ContentBotService } from './content-bot.service';
import { AuthModule } from '../auth/auth.module';
import { HarnessMemberGuard, HarnessDirectorGuard } from '../harness/harness.guards';

@Module({
  imports: [HarnessModule, AuthModule],
  controllers: [ContentController, ContentBotController],
  providers: [ContentService, ContentBotService, HarnessMemberGuard, HarnessDirectorGuard],
  exports: [ContentService],
})
export class ContentModule {}
