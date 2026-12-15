import { Global, Module } from '@nestjs/common';
import { InternalEventsService } from './internal-events.service';

@Global()
@Module({
  providers: [InternalEventsService],
  exports: [InternalEventsService],
})
export class EventsModule {}
