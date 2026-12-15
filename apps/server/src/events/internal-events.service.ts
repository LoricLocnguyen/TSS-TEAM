import { Injectable } from '@nestjs/common';
import { EventEmitter } from 'events';
import { ChatMessagePayload, SystemNotifyPayload } from '@clb/shared';

@Injectable()
export class InternalEventsService extends EventEmitter {
  emitNotificationCreated(notificationId: string): void {
    this.emit('pipeline.notification.created', { notificationId });
  }

  emitChatMessage(payload: ChatMessagePayload): void {
    this.emit('office.chat.message', payload);
  }

  emitSystemNotify(payload: SystemNotifyPayload): void {
    this.emit('office.system.notify', payload);
  }
}
