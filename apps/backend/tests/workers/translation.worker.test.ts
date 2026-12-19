import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  processor: null as ((job: any) => Promise<any>) | null,
  listeners: new Map<string, (...args: any[]) => void>(),
  translateEvent: vi.fn(),
  findById: vi.fn(),
  emit: vi.fn(),
}));

vi.mock('bullmq', () => ({
  Queue: class {
    add = vi.fn();
    close = vi.fn();
    on = vi.fn();
  },
  Worker: class {
    constructor(_name: string, processor: (job: any) => Promise<any>) {
      h.processor = processor;
    }
    on = vi.fn((event: string, cb: (...args: any[]) => void) => {
      h.listeners.set(event, cb);
    });
    close = vi.fn();
  },
  QueueEvents: class {
    on = vi.fn();
    close = vi.fn();
  },
}));

vi.mock('../../src/config/redis.js', () => ({ redisConnection: {} }));
vi.mock('../../src/services/event.service.js', () => ({
  EventService: { translateEvent: h.translateEvent },
}));
vi.mock('../../src/repositories/ticket-event.repository.js', () => ({
  TicketEventRepository: { findById: h.findById },
}));
vi.mock('../../src/config/database.js', () => ({
  db: { transaction: (fn: (tx: any) => Promise<any>) => fn({}) },
}));
vi.mock('../../src/lib/event-emitter.js', () => ({
  default: { emit: h.emit },
}));

await import('../../src/workers/translation.worker.js');
const { logger } = await import('../../src/lib/logger.js');

describe('translationWorker lifecycle logging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('logs completion only in the completed listener (no duplicate log inside processor)', async () => {
    h.translateEvent.mockResolvedValue('नमस्ते');
    h.findById.mockResolvedValue({ id: '18055', ticket_id: '1952' });

    const job = { id: '4114', name: 'TRANSLATE_MESSAGE', data: { eventId: '18055', targetLang: 'hi' } };
    const result = await h.processor!(job);

    expect(result).toEqual({ success: true, eventId: '18055', translatedText: 'नमस्ते' });
    expect(h.emit).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith('[TRANSLATION-WORKER] Processing job 4114 for event 18055');

    h.listeners.get('completed')!(job);
    expect(logger.info).toHaveBeenCalledTimes(2);
    expect(logger.info).toHaveBeenLastCalledWith('[TRANSLATION-WORKER] Job 4114 completed (event 18055)');
  });

  it('rethrows processor errors without duplicate logging and logs warn on retryable failure', async () => {
    const err = new Error('Event not found');
    h.translateEvent.mockRejectedValue(err);

    const job = {
      id: '4114',
      name: 'TRANSLATE_MESSAGE',
      data: { eventId: '18055', targetLang: 'hi' },
      attemptsMade: 1,
      opts: { attempts: 3 },
    };

    await expect(h.processor!(job)).rejects.toThrow('Event not found');
    expect(logger.error).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();

    h.listeners.get('failed')!(job, err);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      '[TRANSLATION-WORKER] Job 4114 failed (attempt 1/3, will retry): Event not found',
      { err, eventId: '18055' }
    );
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('logs error once when all retry attempts are exhausted', () => {
    const err = new Error('Event not found');
    const job = {
      id: '4114',
      data: { eventId: '18055', targetLang: 'hi' },
      attemptsMade: 3,
      opts: { attempts: 3 },
    };

    h.listeners.get('failed')!(job, err);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      '[TRANSLATION-WORKER] Job 4114 failed permanently (attempt 3/3): Event not found',
      { err, eventId: '18055' }
    );
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
