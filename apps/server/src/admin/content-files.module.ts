import { Module } from '@nestjs/common';
import { ContentFilesController } from './content-files.controller';
import { ContentFilesService } from './content-files.service';

@Module({
  controllers: [ContentFilesController],
  providers: [ContentFilesService],
  exports: [ContentFilesService],
})
export class ContentFilesModule {}
