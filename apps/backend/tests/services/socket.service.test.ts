import { EventEmitter } from 'events';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.unmock('../../src/services/socket.service.js');

const h = vi.hoisted(() => ({
  execute: vi.fn(),
  connectionHandler: null as ((socket: any) => void) | null,
}));

vi.mock('../../src/config/database.js', () => ({ db: { execute: h.execute } }));
vi.mock('../../src/sockets/callSignaling.js', () => ({ registerCallSignaling: vi.fn() }));
vi.mock('socket.io', () => ({
  Server: class {
    use = vi.fn();
    on = vi.fn((event: string, cb: (socket: any) => void) => {
      if (event === 'connection') h.connectionHandler = cb;
    });
    to = vi.fn().mockReturnThis();
    emit = vi.fn();
    disconnectSockets = vi.fn();
  },
}));

const { initSocket } = await import('../../src/services/socket.service.js');
const { logger } = await import('../../src/lib/logger.js');

function createFakeSocket(id = 'sock-1', userId = '7', email = 'agent@example.com') {
  const emitter = new EventEmitter();
  const rooms = new Set<string>([id]);
  const emitted: Array<{ event: string; payload: unknown }> = [];

  const socket: any = {
    id,
    user: { userId, email },
    connected: true,
    rooms,
    on: (event: string, fn: (...args: any[]) => void) => emitter.on(event, fn),
    join: vi.fn((room: string) => {
      rooms.add(room);
    }),
    leave: vi.fn((room: string) => {
      rooms.delete(room);
    }),
    emit: vi.fn((event: string, payload?: unknown) => {
      emitted.push({ event, payload });
    }),
    trigger: (event: string, ...args: any[]) => emitter.emit(event, ...args),
    emitted,
  };

  return socket;
}

describe('socket.service room lifecycle and logging', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.connectionHandler = null;
    initSocket({});
  });

  it('deduplicates repeat join_ticket calls for an already-joined room', async () => {
    h.execute.mockResolvedValue({ rows: [{ role: 'ADMIN' }], rowCount: 1 });
    const socket = createFakeSocket();
    h.connectionHandler!(socket);

    socket.trigger('join_ticket', '1947');
    await vi.waitFor(() => expect(socket.join).toHaveBeenCalledWith('ticket_1947'));

    socket.trigger('join_ticket', '1947');
    await Promise.resolve();

    expect(h.execute).toHaveBeenCalledTimes(1);
    expect(socket.join).toHaveBeenCalledTimes(3); // user:, email:, ticket_1947
    expect(socket.emitted.filter((e: any) => e.event === 'joined_room')).toHaveLength(2);
    expect(logger.info).toHaveBeenCalledWith('[SOCKET] User 7 joined room: ticket_1947 (sock-1)');
    expect(
      (logger.info as any).mock.calls.filter(([msg]: [string]) => msg.includes('joined room: ticket_1947'))
    ).toHaveLength(1);
  });

  it('deduplicates concurrent in-flight join_ticket calls', async () => {
    let resolveDb!: (value: any) => void;
    h.execute.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDb = resolve;
        })
    );

    const socket = createFakeSocket();
    h.connectionHandler!(socket);

    socket.trigger('join_ticket', '1948');
    socket.trigger('join_ticket', '1948');

    expect(h.execute).toHaveBeenCalledTimes(1);

    resolveDb({ rows: [{ role: 'ADMIN' }], rowCount: 1 });
    await vi.waitFor(() => expect(socket.rooms.has('ticket_1948')).toBe(true));

    expect(
      (logger.info as any).mock.calls.filter(([msg]: [string]) => msg.includes('joined room: ticket_1948'))
    ).toHaveLength(1);
  });

  it('skips joining if socket disconnects before access check resolves', async () => {
    let resolveDb!: (value: any) => void;
    h.execute.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDb = resolve;
        })
    );

    const socket = createFakeSocket();
    h.connectionHandler!(socket);

    socket.trigger('join_ticket', '1949');
    socket.connected = false;
    resolveDb({ rows: [{ role: 'ADMIN' }], rowCount: 1 });
    await new Promise((r) => setTimeout(r, 0));

    expect(socket.rooms.has('ticket_1949')).toBe(false);
    expect(
      (logger.info as any).mock.calls.filter(([msg]: [string]) => msg.includes('joined room: ticket_1949'))
    ).toHaveLength(0);
  });

  it('ignores leave_ticket when socket is not in the room and logs socket.id when leaving', async () => {
    h.execute.mockResolvedValue({ rows: [{ role: 'ADMIN' }], rowCount: 1 });
    const socket = createFakeSocket();
    h.connectionHandler!(socket);

    socket.trigger('leave_ticket', '1950');
    expect(socket.leave).not.toHaveBeenCalled();

    socket.trigger('join_ticket', '1950');
    await vi.waitFor(() => expect(socket.rooms.has('ticket_1950')).toBe(true));

    socket.trigger('leave_ticket', '1950');
    expect(socket.leave).toHaveBeenCalledWith('ticket_1950');
    expect(logger.info).toHaveBeenCalledWith('[SOCKET] User 7 left room: ticket_1950 (sock-1)');
  });

  it('logs userId, socket.id, and reason on disconnect', () => {
    const socket = createFakeSocket('sock-99', '13', 'u@example.com');
    h.connectionHandler!(socket);

    socket.trigger('disconnect', 'transport close');
    expect(logger.info).toHaveBeenCalledWith(
      '[SOCKET] User disconnected: 13 (sock-99) - reason: transport close'
    );
  });
});
