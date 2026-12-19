import { Worker, Job } from 'bullmq';
import { redisConnection } from '../config/redis.js';
import { EventService } from '../services/event.service.js';
import { logger } from '../lib/logger.js';
import ticketEventEmitter from '../lib/event-emitter.js';
import { TicketEventRepository } from '../repositories/ticket-event.repository.js';
import { db } from '../config/database.js';

export const translationWorker = new Worker(
  'translation-queue',
  async (job: Job) => {
    logger.info(`[TRANSLATION-WORKER] Processing job ${job.id} for event ${job.data.eventId}`);

    if (job.name === 'TRANSLATE_MESSAGE') {
      const { eventId, targetLang } = job.data;

      const translatedText = await EventService.translateEvent(eventId, targetLang);

      // Fetch the updated event to get the ticketId and updated translations object
      const updatedEvent = await db.transaction(async (tx) => {
        return await TicketEventRepository.findById(tx, eventId);
      });

      if (updatedEvent) {
        // Emit a socket event so the frontend can update live
        ticketEventEmitter.emit('ticket_updated', {
          ticketId: updatedEvent.ticket_id,
          data: {
            type: 'TRANSLATION_READY',
            eventId: updatedEvent.id,
            targetLang,
            translatedText,
          },
        });
      }

      return { success: true, eventId, translatedText };
    }
  },
  {
    connection: redisConnection,
    concurrency: 5, // Process 5 translations concurrently
  }
);

translationWorker.on('completed', (job) => {
  logger.info(`[TRANSLATION-WORKER] Job ${job.id} completed (event ${job.data?.eventId})`);
});

translationWorker.on('failed', (job, err) => {
  const attemptsMade = job?.attemptsMade ?? 0;
  const maxAttempts = job?.opts?.attempts ?? 1;
  const meta = { err, eventId: job?.data?.eventId };

  if (attemptsMade >= maxAttempts) {
    logger.error(
      `[TRANSLATION-WORKER] Job ${job?.id} failed permanently (attempt ${attemptsMade}/${maxAttempts}): ${err.message}`,
      meta
    );
  } else {
    logger.warn(
      `[TRANSLATION-WORKER] Job ${job?.id} failed (attempt ${attemptsMade}/${maxAttempts}, will retry): ${err.message}`,
      meta
    );
  }
});
