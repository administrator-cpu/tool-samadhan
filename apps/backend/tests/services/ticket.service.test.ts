import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TicketService } from '../../src/services/ticket.service.js';
import { TicketRepository } from '../../src/repositories/ticket.repository.js';
import { TicketEventRepository } from '../../src/repositories/ticket-event.repository.js';
import { UserRepository } from '../../src/repositories/user.repository.js';
import { CustomerRepository } from '../../src/repositories/customer.repository.js';
import { EmployeeRepository } from '../../src/repositories/employee.repository.js';
import { AssignmentService } from '../../src/services/assignment.service.js';
import { sendTicketUpdateEmail } from '../../src/services/email.service.js';
import { ticketAutomationQueue, translationQueue } from '../../src/config/redis.js';
import { db } from '../../src/config/database.js';
import { logger } from '../../src/lib/logger.js';
import ticketEventEmitter from '../../src/lib/event-emitter.js';
import { AppError } from '../../src/errors/AppError.js';
import { ErrorCodes } from '../../src/errors/error-codes.js';
import { UserRole } from '../../src/types/dto.js';

// Mock dependencies natively with vi
vi.mock('../../src/repositories/ticket.repository.js');
vi.mock('../../src/repositories/ticket-event.repository.js');
vi.mock('../../src/repositories/user.repository.js');
vi.mock('../../src/repositories/customer.repository.js');
vi.mock('../../src/repositories/employee.repository.js');
vi.mock('../../src/services/assignment.service.js');
vi.mock('../../src/services/email.service.js');
vi.mock('../../src/lib/event-emitter.js');

vi.mock('../../src/config/database.js', () => ({
  withTransaction: vi.fn(async (cb: any) => {
    const mockClient = { query: vi.fn() };
    return cb(mockClient);
  }),
  db: {
    transaction: vi.fn(async (cb: any) => {
      const mockTx = { query: vi.fn() };
      return cb(mockTx);
    }),
  },
  postgresPool: { connect: vi.fn() }
}));

describe('TicketService - updateTicketRca', () => {
  const MOCK_TICKET_ID = 't-123';
  const MOCK_ACTOR_ID = 'u-456';
  const MOCK_RCA = 'The server ran out of memory.';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should throw an error if ticket is not found', async () => {
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue(null);

    await expect(
      TicketService.updateTicketRca(MOCK_TICKET_ID, MOCK_RCA, [], [], MOCK_ACTOR_ID)
    ).rejects.toThrow(AppError);
  });

  it('should throw an error if ticket is already closed', async () => {
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      status: 'CLOSED'
    } as any);

    await expect(
      TicketService.updateTicketRca(MOCK_TICKET_ID, MOCK_RCA, [], [], MOCK_ACTOR_ID)
    ).rejects.toThrow('Cannot update RCA for a closed ticket');
  });

  it('should update RCA normally if ticket is RESOLVED but under 24 hours', async () => {
    // Mock resolved_at to be exactly 2 hours ago
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
    
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      status: 'RESOLVED',
      resolved_at: twoHoursAgo
    } as any);

    vi.mocked(TicketRepository.updateFields).mockResolvedValue({ id: MOCK_TICKET_ID, rca: MOCK_RCA } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({ id: 'evt-1' } as any);

    await TicketService.updateTicketRca(MOCK_TICKET_ID, MOCK_RCA, [], [], MOCK_ACTOR_ID);

    // Verify it only updated RCA and did NOT auto-close
    expect(TicketRepository.updateFields).toHaveBeenCalledWith(
      expect.anything(),
      MOCK_TICKET_ID,
      { rca: MOCK_RCA, rca_images: '[]' }
    );

    // Verify only the RCA event was emitted, no STATUS_CHANGED
    expect(ticketEventEmitter.emit).toHaveBeenCalledTimes(1);
    expect(ticketEventEmitter.emit).toHaveBeenCalledWith('ticket_updated', expect.objectContaining({
      data: expect.objectContaining({ type: 'TICKET_RCA_UPDATED' })
    }));
  });

  it('should auto-close the ticket if it has been RESOLVED for over 24 hours', async () => {
    // Mock resolved_at to be 48 hours ago
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
    
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      status: 'RESOLVED',
      resolved_at: fortyEightHoursAgo
    } as any);

    vi.mocked(TicketRepository.updateFields).mockResolvedValue({ id: MOCK_TICKET_ID, status: 'CLOSED' } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({ id: 'evt-1' } as any);

    await TicketService.updateTicketRca(MOCK_TICKET_ID, MOCK_RCA, [], [], MOCK_ACTOR_ID);

    // Verify it updated RCA AND bundled the CLOSED status
    expect(TicketRepository.updateFields).toHaveBeenCalledWith(
      expect.anything(),
      MOCK_TICKET_ID,
      expect.objectContaining({
        rca: MOCK_RCA,
        rca_images: '[]',
        status: 'CLOSED',
        allow_customer_reply: false,
        closed_at: expect.any(Date)
      })
    );

    // Verify both socket events were emitted
    expect(ticketEventEmitter.emit).toHaveBeenCalledTimes(2);
  });
});

describe('TicketService - createTicket with inactive user status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should throw CUSTOMER_INACTIVE when sales creates a ticket for an inactive customer email', async () => {
    vi.mocked(UserRepository.findByEmail).mockResolvedValue({
      id: 'cust-user-1',
      role: UserRole.USER,
      is_active: false,
    } as any);

    await expect(
      TicketService.createTicket(
        { customerEmail: 'inactive@customer.com', issueCategoryId: '1' },
        'sales-user-1',
        UserRole.SALES
      )
    ).rejects.toMatchObject({
      statusCode: 400,
      code: ErrorCodes.CUSTOMER_INACTIVE,
      message: 'Customer account is inactive.',
    });
  });

  it('should throw ACCOUNT_INACTIVE when an inactive user tries to create a ticket', async () => {
    vi.mocked(UserRepository.findById).mockResolvedValue({
      id: 'cust-user-1',
      role: UserRole.USER,
      is_active: false,
    } as any);

    await expect(
      TicketService.createTicket(
        { issueCategoryId: '1' },
        'cust-user-1',
        UserRole.USER
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      code: ErrorCodes.ACCOUNT_INACTIVE,
      message: 'Your account has been deactivated. Please contact support.',
    });
  });
});

describe('TicketService - post-commit side-effects', () => {
  let order: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    order = [];

    vi.mocked(db.transaction).mockImplementation(async (cb: any) => {
      const value = await cb({ query: vi.fn() });
      order.push('tx:commit');
      return value;
    });

    vi.mocked(translationQueue.add).mockImplementation(async () => {
      order.push('translationQueue.add');
      return {} as any;
    });

    vi.mocked(ticketAutomationQueue.add).mockImplementation(async (name: string) => {
      order.push(`ticketAutomationQueue.add:${name}`);
      return {} as any;
    });

    vi.mocked(ticketEventEmitter.emit).mockImplementation((() => {
      order.push('ticketEventEmitter.emit');
      return true;
    }) as any);

    vi.mocked(sendTicketUpdateEmail).mockImplementation(async () => {
      order.push('sendTicketUpdateEmail');
    });
  });

  it('enqueues translation, automation jobs, and socket emit strictly after commit in createTicket', async () => {
    vi.mocked(UserRepository.findById)
      .mockResolvedValueOnce({ id: 'u-1', is_active: true } as any)
      .mockResolvedValueOnce({ id: 'u-agent', name: 'Agent One', email: 'agent@example.com' } as any);
    vi.mocked(CustomerRepository.findByUserId).mockResolvedValue({ id: 'c-1' } as any);
    vi.mocked(TicketRepository.create).mockResolvedValue({ id: '1952', status: 'OPEN' } as any);
    vi.mocked(TicketEventRepository.insertEvent)
      .mockResolvedValueOnce({ id: '18054' } as any)
      .mockResolvedValueOnce({ id: '18055' } as any);
    vi.mocked(AssignmentService.assignAgentAutomatically).mockResolvedValue('8');
    vi.mocked(EmployeeRepository.findByRowId).mockResolvedValue({ id: '8', user_id: 'u-agent' } as any);
    vi.mocked(TicketRepository.getCustomerContactInfo).mockResolvedValue({
      user_id: 'u-1',
      name: 'Cust',
      email: 'cust@example.com',
      ticket_no: 'T-1952',
      category: 'Link Down',
      circuit_description: 'CIR-1',
    } as any);

    await TicketService.createTicket({ issueCategoryId: '1', message: 'Link down' }, 'u-1', UserRole.USER);

    const commitIdx = order.indexOf('tx:commit');
    expect(commitIdx).toBe(0);
    expect(order.indexOf('translationQueue.add')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketAutomationQueue.add:AGENT_ASSIGNMENT_CHECK')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketAutomationQueue.add:TROUBLESHOOTING_UPDATE')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketAutomationQueue.add:FINAL_ACTIVITY_CHECK')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketAutomationQueue.add:MTTR_BREACH_ESCALATION')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketEventEmitter.emit')).toBeGreaterThan(commitIdx);
    expect(translationQueue.add).toHaveBeenCalledWith('TRANSLATE_MESSAGE', { eventId: '18055', targetLang: 'hi' });
  });

  it('sends email, socket emit, and translation enqueue strictly after commit in addTicketEvent', async () => {
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      id: '1952',
      status: 'IN_PROGRESS',
      allow_customer_reply: true,
    } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({
      id: '18056',
      ticket_id: '1952',
      event_type: 'AGENT_REPLY',
      message: 'Checking now',
      metadata: {},
      visible_to_customer: true,
      created_at: new Date(),
    } as any);
    vi.mocked(UserRepository.findById).mockResolvedValue({ id: 'u-agent', name: 'Agent One' } as any);
    vi.mocked(TicketRepository.getCustomerContactInfo).mockResolvedValue({
      name: 'Cust',
      email: 'cust@example.com',
      ticket_no: 'T-1952',
      circuit_description: 'CIR-1',
    } as any);

    await TicketService.addTicketEvent(
      '1952',
      { message: 'Checking now', visibleToCustomer: true },
      'u-agent',
      UserRole.SUPPORT_AGENT
    );

    const commitIdx = order.indexOf('tx:commit');
    expect(commitIdx).toBe(0);
    expect(order.indexOf('sendTicketUpdateEmail')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketEventEmitter.emit')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('translationQueue.add')).toBeGreaterThan(commitIdx);
  });

  it('enqueues translation and emits socket update strictly after commit in reassignTicket', async () => {
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      id: '1952',
      status: 'IN_PROGRESS',
      current_assigned_employee_id: '8',
    } as any);
    vi.mocked(TicketRepository.updateFields).mockResolvedValue({ id: '1952', status: 'IN_PROGRESS' } as any);
    vi.mocked(EmployeeRepository.findByRowId).mockResolvedValue({ id: '9', user_id: 'u-agent-2' } as any);
    vi.mocked(UserRepository.findById).mockResolvedValue({ id: 'u-agent-2', name: 'Agent Two', email: 'a2@example.com' } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({
      id: '18057',
      ticket_id: '1952',
      event_type: 'TICKET_ASSIGNED',
      message: 'Ticket reassigned to Agent Two',
      metadata: { assigned_to: '9' },
      visible_to_customer: true,
      created_at: new Date(),
    } as any);
    vi.mocked(TicketRepository.getCustomerContactInfo).mockResolvedValue(null);

    await TicketService.reassignTicket('1952', '9', 'u-admin');

    const commitIdx = order.indexOf('tx:commit');
    expect(commitIdx).toBe(0);
    expect(order.indexOf('translationQueue.add')).toBeGreaterThan(commitIdx);
    expect(order.indexOf('ticketEventEmitter.emit')).toBeGreaterThan(commitIdx);
    expect(translationQueue.add).toHaveBeenCalledWith('TRANSLATE_MESSAGE', { eventId: '18057', targetLang: 'hi' });
  });

  it('triggers zero side-effects when the DB transaction rolls back on commit', async () => {
    vi.mocked(db.transaction).mockImplementation(async (cb: any) => {
      await cb({ query: vi.fn() });
      throw new Error('Serialization failure on COMMIT');
    });

    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      id: '1952',
      status: 'IN_PROGRESS',
      allow_customer_reply: true,
    } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({
      id: '18058',
      ticket_id: '1952',
      event_type: 'AGENT_REPLY',
      message: 'Will rollback',
      metadata: {},
      visible_to_customer: true,
      created_at: new Date(),
    } as any);
    vi.mocked(UserRepository.findById).mockResolvedValue({ id: 'u-agent', name: 'Agent One' } as any);
    vi.mocked(TicketRepository.getCustomerContactInfo).mockResolvedValue({
      name: 'Cust',
      email: 'cust@example.com',
      ticket_no: 'T-1952',
    } as any);

    await expect(
      TicketService.addTicketEvent('1952', { message: 'Will rollback' }, 'u-agent', UserRole.SUPPORT_AGENT)
    ).rejects.toThrow('Serialization failure on COMMIT');

    expect(translationQueue.add).not.toHaveBeenCalled();
    expect(ticketAutomationQueue.add).not.toHaveBeenCalled();
    expect(ticketEventEmitter.emit).not.toHaveBeenCalled();
    expect(sendTicketUpdateEmail).not.toHaveBeenCalled();
  });

  it('does not fail an already-committed write if Redis post-commit enqueue rejects', async () => {
    vi.mocked(translationQueue.add).mockRejectedValueOnce(new Error('Redis connection lost'));
    vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
      id: '1952',
      status: 'IN_PROGRESS',
      allow_customer_reply: true,
    } as any);
    vi.mocked(TicketEventRepository.insertEvent).mockResolvedValue({
      id: '18059',
      ticket_id: '1952',
      event_type: 'USER_REPLY',
      message: 'Hello',
      metadata: {},
      visible_to_customer: true,
      created_at: new Date(),
    } as any);
    vi.mocked(UserRepository.findById).mockResolvedValue({ id: 'u-1', name: 'Cust' } as any);

    const event = await TicketService.addTicketEvent('1952', { message: 'Hello' }, 'u-1', UserRole.USER);

    expect(event.id).toBe('18059');
    expect(logger.warn).toHaveBeenCalledWith(
      '[QUEUE] Post-commit enqueue failed (addTicketEvent):',
      expect.any(Error)
    );
  });
});
