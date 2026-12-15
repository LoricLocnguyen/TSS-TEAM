import { Processor, WorkerHost, OnWorkerEvent } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';

export interface NotificationJobData {
  type: 'pipeline_assigned' | 'pipeline_completed' | 'pipeline_rejected' | 'guest_reaction' | 'guest_comment';
  targetAgentId: string;
  message: string;
  payload?: Record<string, unknown>;
}

export interface MediaJobData {
  type: 'image_generation' | 'video_processing' | 'audio_transcription';
  url: string;
  options?: Record<string, unknown>;
}

@Processor('notifications')
@Injectable()
export class NotificationProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationProcessor.name);

  async process(job: Job<NotificationJobData>): Promise<void> {
    const { type, targetAgentId, message, payload } = job.data;

    this.logger.log(`Processing notification job ${job.id}: ${type} for agent ${targetAgentId}`);

    // Simulate notification processing
    // In a real implementation, this would:
    // - Send Telegram message via bot
    // - Send WebSocket notification
    // - Send email if configured
    // - Log to notification history

    switch (type) {
      case 'pipeline_assigned':
        this.logger.log(`Pipeline assigned notification: ${message}`);
        break;
      case 'pipeline_completed':
        this.logger.log(`Pipeline completed notification: ${message}`);
        break;
      case 'pipeline_rejected':
        this.logger.log(`Pipeline rejected notification: ${message}`);
        break;
      case 'guest_reaction':
        this.logger.log(`Guest reaction notification: ${message}`);
        break;
      case 'guest_comment':
        this.logger.log(`Guest comment notification: ${message}`);
        break;
    }

    // Simulate some processing time
    await new Promise((resolve) => setTimeout(resolve, 100));

    this.logger.log(`Notification job ${job.id} completed`);
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<NotificationJobData>) {
    this.logger.debug(`Notification job ${job.id} completed successfully`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<NotificationJobData> | undefined, err: Error) {
    this.logger.error(`Notification job ${job?.id} failed:`, err);
  }
}

@Processor('media')
@Injectable()
export class MediaProcessor extends WorkerHost {
  private readonly logger = new Logger(MediaProcessor.name);

  async process(job: Job<MediaJobData>): Promise<{ resultUrl: string }> {
    const { type, url, options } = job.data;

    this.logger.log(`Processing media job ${job.id}: ${type} for ${url}`);

    // Simulate media processing
    // In a real implementation, this would:
    // - Call external AI APIs (FreeLLMAPI, etc.)
    // - Process images/videos/audio
    // - Store results in object storage
    // - Return result URLs

    await new Promise((resolve) => setTimeout(resolve, 500));

    const resultUrl = `https://storage.example.com/processed/${job.id}.${type === 'video_processing' ? 'mp4' : 'jpg'}`;

    this.logger.log(`Media job ${job.id} completed, result: ${resultUrl}`);

    return { resultUrl };
  }

  @OnWorkerEvent('completed')
  onCompleted(job: Job<MediaJobData>, result: { resultUrl: string }) {
    this.logger.debug(`Media job ${job.id} completed with result: ${result.resultUrl}`);
  }

  @OnWorkerEvent('failed')
  onFailed(job: Job<MediaJobData> | undefined, err: Error) {
    this.logger.error(`Media job ${job?.id} failed:`, err);
  }
}