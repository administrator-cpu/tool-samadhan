import crypto from 'crypto';
import { performance } from 'perf_hooks';
import { sql } from 'drizzle-orm';
import { db } from '../config/database.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { NotificationService } from './notification/notification.service.js';
import { TicketEventRepository } from '../repositories/ticket-event.repository.js';
import { EmployeeRepository } from '../repositories/employee.repository.js';
import { CustomerRepository, CustomerTicketContext } from '../repositories/customer.repository.js';
import { UserRepository } from '../repositories/user.repository.js';
import { IssueCategoryRepository } from '../repositories/issue-category.repository.js';
import { AssignmentService, ADVISORY_LOCK_NS, SelectedAgent } from './assignment.service.js';
import { sendTicketConfirmationEmail, sendTicketCreatedHelpdeskEmail, sendImmediateAgentAssignmentEmails, sendTicketUpdateEmail, sendTicketStatusUpdateEmail, sendTicketRcaEmail, sendAgentReassignmentEmail, sendTicketReopenedAgentEmail } from './email.service.js';
import { sendTicketCreatedSms, sendStaffUpdateSms, sendTicketResolvedSms, sendTicketReopenedSms, sendRootCauseAnalysisSms } from './sms.service.js';
import { AppError } from '../errors/AppError.js';
import { ErrorCodes } from '../errors/error-codes.js';
import { UserService } from './user.service.js';
import ticketEventEmitter from '../lib/event-emitter.js';
import { UserRole, isCustomerRole } from '../types/dto.js';
import { TicketStatus } from '../types/enums.js';
import { formatTicketEvent } from '../utils/event-formatter.js';
import { ticketAutomationQueue, translationQueue } from '../config/redis.js';
import { logger } from '../lib/logger.js';
import { publishNotificationEvent } from '../lib/notification-events.js';
import { env } from '../config/environment.js';

const SLOW_CREATE_TX_MS = 250;
const SLOW_CREATE_TOTAL_MS = 500;

async function enqueuePostCommit(
  label: string,
  jobs: Array<Promise<unknown>>,
  meta?: Record<string, unknown>
): Promise<void> {
  if (jobs.length === 0) return;
  const settled = await Promise.allSettled(jobs);
  for (const outcome of settled) {
    if (outcome.status === 'rejected') {
      if (meta) {
        logger.warn(`[QUEUE] Post-commit enqueue failed (${label})`, { ...meta, err: outcome.reason });
      } else {
        logger.warn(`[QUEUE] Post-commit enqueue failed (${label}):`, outcome.reason);
      }
    }
  }
}

async function runIsolatedNotification(
  channel: string,
  meta: { traceId: string; ticketId: string; ticketNo: string },
  fn: () => Promise<unknown>
): Promise<void> {
  try {
    await fn();
  } catch (err) {
    logger.error('[TICKET-CREATE] Post-commit notification failed', { ...meta, channel, err });
  }
}

export class TicketService {
  static async createTicket(dto: any, actorUserId: string, actorRole: string, requestId?: string) {
    const traceId = requestId || crypto.randomUUID().slice(0, 8);
    const startTotal = performance.now();

    // 1. Pre-transaction fast validation (zero locks held)
    const startPrecheck = performance.now();
    let customerLookup: { userId?: string; customerRowId?: string; email?: string } | null = null;

    if (isCustomerRole(actorRole)) {
      customerLookup = { userId: actorUserId };
    } else if (dto.customerId) {
      customerLookup = { customerRowId: String(dto.customerId) };
    } else if (dto.customerEmail) {
      customerLookup = { email: String(dto.customerEmail) };
    }

    if (!customerLookup) {
      throw new AppError(400, 'Customer ID is required', ErrorCodes.VALIDATION_ERROR);
    }

    const [customerCtx, category] = await Promise.all([
      CustomerRepository.findTicketContext(db, customerLookup),
      IssueCategoryRepository.findById(db, String(dto.issueCategoryId || '')),
    ]);

    if (isCustomerRole(actorRole)) {
      if (customerCtx && !customerCtx.isActive) {
        logger.warn('[TICKET-CREATE] Inactive customer blocked', { traceId, actorUserId, actorRole });
        throw new AppError(403, 'Your account has been deactivated. Please contact support.', ErrorCodes.ACCOUNT_INACTIVE);
      }
      if (!customerCtx || !customerCtx.customerId) {
        throw new AppError(404, 'Customer record not found', ErrorCodes.CUSTOMER_NOT_FOUND);
      }
    } else if (dto.customerId) {
      if (!customerCtx || !customerCtx.customerId) {
        throw new AppError(404, 'Customer record not found', ErrorCodes.CUSTOMER_NOT_FOUND);
      }
      if (!customerCtx.isActive) {
        logger.warn('[TICKET-CREATE] Inactive customer rejected by staff', { traceId, customerId: dto.customerId, actorRole });
        throw new AppError(400, 'Customer account is inactive.', ErrorCodes.CUSTOMER_INACTIVE);
      }
    } else {
      if (!customerCtx) {
        throw new AppError(404, 'Customer with this email not found', ErrorCodes.CUSTOMER_NOT_FOUND);
      }
      if (!isCustomerRole(customerCtx.role)) {
        throw new AppError(400, 'Provided email does not belong to a customer', ErrorCodes.VALIDATION_ERROR);
      }
      if (!customerCtx.isActive) {
        logger.warn('[TICKET-CREATE] Inactive customer email rejected', { traceId, actorRole });
        throw new AppError(400, 'Customer account is inactive.', ErrorCodes.CUSTOMER_INACTIVE);
      }
      if (!customerCtx.customerId) {
        throw new AppError(404, 'Customer record not found', ErrorCodes.CUSTOMER_NOT_FOUND);
      }
    }

    if (!category || category.is_active === false) {
      logger.warn('[TICKET-CREATE] Invalid or inactive issue category', {
        traceId,
        issueCategoryId: dto.issueCategoryId,
        actorRole,
      });
      throw new AppError(400, 'Selected issue category is invalid or inactive.', ErrorCodes.VALIDATION_ERROR);
    }

    const customerId = customerCtx.customerId;
    const precheckMs = Math.round(performance.now() - startPrecheck);
    const circuit = typeof dto.circuitDescription === 'string' ? dto.circuitDescription.trim() : '';
    const initialMessage = typeof dto.message === 'string' && dto.message.trim() !== '' ? dto.message.trim() : null;
    const issueCategoryId = String(dto.issueCategoryId);

    // 2. Short, deadlock-free write transaction (strict lock order: 1001 circuit -> 1002 category)
    const startTx = performance.now();
    let circuitCheckMs = 0;
    let assignMs = 0;
    let insertMs = 0;

    let result: {
      ticket: any;
      selectedAgent: SelectedAgent | null;
      assignedEventId: string | null;
      info: {
        user_id: string;
        agent_user_id: string | null;
        name: string;
        email: string | null;
        phone: string | null;
        ticket_no: string;
        customer_id: string | null;
        category: string;
        message: string | null;
        circuit_description: string | null;
        alternate_email: string | null;
        agent_name: string | null;
      };
    };

    try {
      result = await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '3000ms'`);
        await tx.execute(sql`SET LOCAL statement_timeout = '5000ms'`);

        if (circuit !== '') {
          const tCircuit = performance.now();
          await tx.execute(
            sql`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_NS.CIRCUIT_DEDUP}, hashtext(${circuit.toUpperCase()}))`
          );
          const activeTicket = await TicketRepository.findActiveTicketByCircuit(tx, circuit);
          circuitCheckMs = Math.round(performance.now() - tCircuit);

          if (activeTicket) {
            logger.warn('[TICKET-CREATE] Duplicate active circuit rejected', {
              traceId,
              circuit,
              existingTicketId: activeTicket.id,
              existingTicketNo: activeTicket.ticket_no,
              customerId,
              actorRole,
            });
            throw new AppError(400, 'There is already an open ticket raised in Samadhan', ErrorCodes.VALIDATION_ERROR);
          }
        }

        const tAssign = performance.now();
        const selectedAgent = await AssignmentService.selectAgentForNewTicket(tx, customerId, issueCategoryId);
        assignMs = Math.round(performance.now() - tAssign);

        const tInsert = performance.now();
        const initialStatus = selectedAgent ? TicketStatus.IN_PROGRESS : TicketStatus.OPEN;
        const ticket = await TicketRepository.create(tx, {
          customerId,
          createdByUserId: (!isCustomerRole(actorRole) && actorRole !== 'GUEST') ? actorUserId : null,
          assignedEmployeeId: selectedAgent ? selectedAgent.employeeId : null,
          issueCategoryId,
          circuitDescription: circuit,
          status: initialStatus,
          alternateEmail: Array.isArray(dto.alternateEmail) ? dto.alternateEmail.join(',') : (dto.alternateEmail || undefined),
          contactPhone: dto.contactPhone || undefined,
        });

        const eventsToInsert: Array<Record<string, any>> = [
          {
            ticket_id: ticket.id,
            actor_user_id: actorRole === 'GUEST' ? null : actorUserId,
            event_type: 'TICKET_CREATED',
            message: initialMessage,
            metadata: {
              source: 'WEB',
              attachments: dto.metadata?.attachments || [],
              ...(actorRole === 'GUEST' ? { isGuest: true, circuitId: circuit } : {}),
            },
            visible_to_customer: true,
          },
        ];

        if (selectedAgent) {
          eventsToInsert.push({
            ticket_id: ticket.id,
            actor_user_id: null,
            event_type: 'TICKET_ASSIGNED',
            message: `Ticket assign to ${selectedAgent.name || 'Agent'}`,
            metadata: { assigned_to: selectedAgent.employeeId },
            visible_to_customer: true,
          });
        }

        const insertedEvents = await TicketEventRepository.insertEvents(tx, eventsToInsert);
        const assignedEventId = selectedAgent ? (insertedEvents[1]?.id ?? null) : null;
        insertMs = Math.round(performance.now() - tInsert);

        const info = {
          user_id: customerCtx.userId,
          agent_user_id: selectedAgent?.userId || null,
          name: customerCtx.name,
          email: customerCtx.email,
          phone: customerCtx.phone,
          ticket_no: ticket.ticket_no,
          customer_id: customerCtx.customerCode,
          category: category.name,
          message: initialMessage,
          circuit_description: ticket.circuit_description ?? null,
          alternate_email: (ticket as any).alternate_email ?? null,
          agent_name: selectedAgent?.name || null,
        };

        return { ticket, selectedAgent, assignedEventId, info };
      });
    } catch (err: any) {
      if (err instanceof AppError) {
        throw err;
      }

      const pgCode = err?.code || err?.cause?.code;
      const pgConstraint = err?.constraint || err?.cause?.constraint;
      logger.error('[TICKET-CREATE] Transaction failed', {
        traceId,
        actorRole,
        customerId,
        issueCategoryId,
        circuit: circuit || undefined,
        pgCode,
        pgConstraint,
        durationMs: Math.round(performance.now() - startTotal),
        err,
      });

      if (pgCode === '55P03' || pgCode === '57014') {
        throw new AppError(503, 'Service is temporarily busy creating tickets. Please retry in a moment.', ErrorCodes.INTERNAL_ERROR);
      }
      if (pgCode === '23503') {
        throw new AppError(400, 'Referenced customer or issue category does not exist.', ErrorCodes.VALIDATION_ERROR);
      }
      throw err;
    }

    const txMs = Math.round(performance.now() - startTx);
    const assignedAgentId = result.selectedAgent?.employeeId ?? null;
    const logMeta = {
      traceId,
      ticketId: result.ticket.id,
      ticketNo: result.ticket.ticket_no,
    };

    // 3. Post-commit side-effects (strictly after commit; failures never fail HTTP 201)
    const startQueue = performance.now();
    const now = Date.now();
    const automationBulkJobs = [
      { name: 'TROUBLESHOOTING_UPDATE', data: { ticketId: result.ticket.id }, opts: { delay: 15 * 60 * 1000, jobId: `troubleshoot-${result.ticket.id}-${now}` } },
      { name: 'FINAL_ACTIVITY_CHECK', data: { ticketId: result.ticket.id }, opts: { delay: 45 * 60 * 1000, jobId: `final-activity-${result.ticket.id}-${now}` } },
      { name: 'MTTR_BREACH_ESCALATION', data: { ticketId: result.ticket.id }, opts: { delay: 4 * 60 * 60 * 1000, jobId: `mttr-breach-${result.ticket.id}-${now}` } },
      { name: 'AGENT_ASSIGNMENT_CHECK', data: { ticketId: result.ticket.id }, opts: { delay: 2 * 60 * 1000, jobId: `agent-assign-${result.ticket.id}-${now}` } },
    ];

    const postCommitJobs: Array<Promise<unknown>> = [
      ticketAutomationQueue.addBulk(automationBulkJobs),
    ];
    if (result.assignedEventId) {
      postCommitJobs.push(
        translationQueue.add('TRANSLATE_MESSAGE', {
          eventId: result.assignedEventId,
          targetLang: 'hi',
        })
      );
    }
    await enqueuePostCommit('createTicket', postCommitJobs, logMeta);
    const queueMs = Math.round(performance.now() - startQueue);

    try {
      ticketEventEmitter.emit('ticket_updated', {
        ticketId: result.ticket.id,
        data: { type: 'TICKET_CREATED', ticket: result.ticket },
      });
    } catch (err) {
      logger.error('[TICKET-CREATE] Socket event emit failed', { ...logMeta, err });
    }

    try {
      publishNotificationEvent('ticket.created', result.ticket.id, actorUserId, {
        assignedEmployeeId: assignedAgentId,
      });
    } catch (err) {
      logger.error('[TICKET-CREATE] Notification event publish failed', { ...logMeta, err });
    }

    // Background sequential emails/pushes with per-channel error isolation
    (async () => {
      const { info, selectedAgent } = result;

      await runIsolatedNotification('customer_email', logMeta, () =>
        sendTicketConfirmationEmail({
          name: info.name,
          email: info.email || '',
          ticketNo: info.ticket_no,
          alternateEmail: info.alternate_email || undefined,
          circuitId: info.circuit_description || undefined,
          attachments: dto.metadata?.attachments,
        })
      );

      if (env.notifications.legacyTicketPushEnabled) {
        await runIsolatedNotification('customer_push', logMeta, () =>
          NotificationService.notify({
            userIds: [Number(info.user_id)],
            title: `Ticket ${info.ticket_no} created`,
            body: `Your ticket regarding ${info.category} has been created.`,
            data: { ticketId: result.ticket.id },
          })
        );
      }

      await runIsolatedNotification('helpdesk_email', logMeta, () =>
        sendTicketCreatedHelpdeskEmail({
          customerName: info.name,
          ticketNo: info.ticket_no,
          category: info.category,
          circuitId: info.circuit_description || undefined,
          attachments: dto.metadata?.attachments,
        })
      );

      if (selectedAgent && selectedAgent.email) {
        await runIsolatedNotification('agent_email', logMeta, () =>
          sendImmediateAgentAssignmentEmails({
            customerName: info.name,
            agentName: selectedAgent.name,
            agentEmail: selectedAgent.email!,
            ticketNo: info.ticket_no,
            category: info.category,
            circuitId: info.circuit_description || undefined,
          })
        );
      }

      if (selectedAgent && env.notifications.legacyTicketPushEnabled && info.agent_user_id) {
        await runIsolatedNotification('agent_push', logMeta, () =>
          NotificationService.notify({
            userIds: [Number(info.agent_user_id)],
            title: `Ticket ${info.ticket_no} assigned`,
            body: `You have been assigned to ticket ${info.ticket_no}.`,
            data: { ticketId: result.ticket.id },
          })
        );
      }
    })();

    const totalMs = Math.round(performance.now() - startTotal);
    const timingsMs = { precheckMs, txMs, circuitCheckMs, assignMs, insertMs, queueMs, totalMs };

    if (!result.selectedAgent) {
      logger.warn('[TICKET-CREATE] No active agent available for category', {
        ...logMeta,
        issueCategoryId,
        customerId,
      });
    }

    if (txMs > SLOW_CREATE_TX_MS || totalMs > SLOW_CREATE_TOTAL_MS) {
      logger.warn('[TICKET-CREATE] Slow ticket creation detected', {
        ...logMeta,
        actorRole,
        issueCategoryId,
        timingsMs,
      });
    } else {
      logger.info('[TICKET-CREATE] Ticket created', {
        ...logMeta,
        customerId,
        actorRole,
        issueCategoryId,
        status: result.ticket.status,
        assignedAgentId,
        assignmentSource: result.selectedAgent?.source ?? 'unassigned',
        timingsMs,
      });
    }

    return { ticket: result.ticket, assignedAgentId };
  }

  static async listUserTickets(userId: string, role: string, page: number, limit: number, filters: any) {
    const tx = db; const client = db;
    try {
      const queryFilters: any = { 
        statusGroup: filters.statusGroup,
        status: filters.status,
        searchQuery: filters.searchQuery,
        sortField: filters.sortField,
        sortOrder: filters.sortOrder,
        isCustomer: isCustomerRole(role),
      };

      if (isCustomerRole(role)) {
        const cust = await CustomerRepository.findByUserId(tx, userId);
        if (!cust) return { tickets: [], pagination: { totalPages: 0, currentPage: page, limit, totalCount: 0 } };
        queryFilters.customerId = cust.id;

        // Only legacy B2B customers (USER) have CRM circuits; END_USER subscribers live in BharatRadius
        if (role === UserRole.USER) {
          const user = await UserRepository.findById(tx, userId);
          if (user) {
             try {
               const crmData = await UserService.getCustomerConnectionsFromCrm(user.name);
               if (crmData && crmData.connections) {
                  queryFilters.crmCircuitIds = crmData.connections.map(c => c.id).filter(Boolean);
               }
             } catch (e) {
               console.error("Failed to fetch CRM connections for ticket filtering");
             }
          }
        }
      } else if (role === UserRole.SUPPORT_AGENT) {
        const emp = await EmployeeRepository.findByUserId(tx, userId);
        if (!emp) return { tickets: [], pagination: { totalPages: 0, currentPage: page, limit, totalCount: 0 } };
        queryFilters.employeeId = emp.id;
      } else if (role === UserRole.SALES) {
        queryFilters.salesUserId = userId;
      }

      if (['ADMIN'].includes(role)) {
        if (filters.ownership) queryFilters.ownership = filters.ownership;
        if (filters.agentId) queryFilters.employeeId = filters.agentId;
      }

      const offset = (page - 1) * limit;
      const { tickets, totalCount } = await TicketRepository.findUserTickets(tx, queryFilters, limit, offset);
      
      const totalPages = Math.ceil(totalCount / limit);
      
      return {
        tickets,
        pagination: { totalPages, currentPage: page, limit, totalCount }
      };
    } finally {
      // client.release();
    }
  }

  static async getTicketTimeline(ticketId: string, userId: string, role: string, afterEventId?: string, limit: number = 200) {
    const tx = db; const client = db;
    try {
      const ticketInfo = await TicketRepository.findTicketTimelineInfo(tx, ticketId);
      if (!ticketInfo) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);

      if (isCustomerRole(role) && !await TicketRepository.checkCustomerOwnership(tx, ticketInfo.customer_row_id, userId)) {
        throw new AppError(403, 'You do not have access to this ticket', ErrorCodes.FORBIDDEN);
      }
      
      if (role === UserRole.SUPPORT_AGENT) {
        const emp = await EmployeeRepository.findByUserId(tx, userId);
        if (ticketInfo.current_assigned_employee_id !== emp?.id) {
          throw new AppError(403, 'You are not assigned to this ticket', ErrorCodes.FORBIDDEN);
        }
      }

      let events = [];
      let hasMore = false;
      
      if (afterEventId) {
        const eventRes = await TicketEventRepository.findMissedEvents(db, ticketId, afterEventId, limit);
        events = eventRes.events;
        hasMore = eventRes.hasMore;
      } else {
        events = await TicketEventRepository.findByTicketId(tx, ticketId, isCustomerRole(role));
      }

      events = events.map(e => formatTicketEvent(e));

      const formattedTicket = {
        ...ticketInfo,
        customer: {
          name: ticketInfo.customer_name,
          customer_id: ticketInfo.customer_id,
          email: ticketInfo.customer_email,
          phone: ticketInfo.customer_phone
        },
        assigned_employee: ticketInfo.current_assigned_employee_id ? {
          name: ticketInfo.assigned_employee_name,
          profile_image: ticketInfo.assigned_employee_profile_image
        } : null
      };

      return {
        ticket: formattedTicket,
        events,
        hasMore
      };
    } finally {
      // client.release();
    }
  }

  static async addTicketEvent(ticketId: string, dto: any, actorUserId: string, role: string) {
    const result = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);
      
      if (ticket.status === 'CLOSED') {
        throw new AppError(403, 'Cannot add events to a closed ticket', ErrorCodes.TICKET_CLOSED);
      }

      if (isCustomerRole(role) && !ticket.allow_customer_reply) {
        throw new AppError(403, 'Replies are currently disabled for this ticket', ErrorCodes.TICKET_LOCKED);
      }

      let eventType = 'INTERNAL_NOTE';
      let visibleToCustomer = dto.visibleToCustomer !== false;
      
      if (isCustomerRole(role)) {
        eventType = 'USER_REPLY';
        visibleToCustomer = true;
      } else if (role === UserRole.SUPPORT_AGENT) {
        eventType = 'AGENT_REPLY';
      } else if (['ADMIN', 'MANAGER'].includes(role)) {
        eventType = 'ADMIN_REPLY';
      }

      const rawEvent = await TicketEventRepository.insertEvent(tx, {
        ticket_id: ticketId,
        actor_user_id: actorUserId,
        event_type: eventType,
        message: dto.message,
        metadata: dto.metadata || {},
        visible_to_customer: visibleToCustomer
      });

      const actor = await UserRepository.findById(tx, actorUserId);
      const eventRaw = { ...rawEvent, actor_name: actor?.name || null, actor_translated_names: actor?.translated_names || null };
      const event = formatTicketEvent(eventRaw);

      if (ticket.status === 'OPEN') {
        await TicketRepository.updateStatus(tx, ticketId, 'IN_PROGRESS');
      }

      const isStaffReply = eventType === 'AGENT_REPLY' || eventType === 'ADMIN_REPLY';
      let emailPayload: {
        name: any;
        email: any;
        ticketNo: any;
        agentName: string;
        message: any;
        attachments: any;
        alternateEmail: any;
        circuitId: any;
      } | null = null;
      
      if (isStaffReply) {
        const info = await TicketRepository.getCustomerContactInfo(tx, ticketId);
        const shouldSendEmail = dto.send_email !== false; // Default to true if undefined
        
        if (info && actor && visibleToCustomer && shouldSendEmail) {
          emailPayload = {
            name: info.name,
            email: info.email,
            ticketNo: info.ticket_no,
            agentName: actor.name,
            message: dto.message,
            attachments: dto.metadata?.attachments,
            alternateEmail: info.alternate_email,
            circuitId: info.circuit_description
          };
        }
      }

      return { event, rawEventId: rawEvent.id, eventType, visibleToCustomer, emailPayload };
    });

    if (result.emailPayload) {
      // Fire-and-forget the email so it doesn't bottleneck the HTTP response
      sendTicketUpdateEmail(result.emailPayload).catch(err => {
        // We can just log it, no need to fail the entire ticket reply
        logger.error('[EMAIL] Failed to send ticket update email', err);
      });
    }

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'NEW_EVENT', event: result.event }
    });

    // Queue for background translation for LIVE ticket bursts
    if (dto.message) {
      await enqueuePostCommit('addTicketEvent', [
        translationQueue.add('TRANSLATE_MESSAGE', {
          eventId: result.event.id,
          targetLang: 'hi' // Defaulting to Hindi for now
        })
      ]);
    }

    publishNotificationEvent(result.visibleToCustomer ? 'ticket.reply' : 'ticket.internal_note', ticketId, actorUserId, {
      ticketEventId: result.rawEventId != null ? String(result.rawEventId) : null,
      replyType: result.eventType,
      actorRole: role,
    });

    return result.event;
  }

  static async updateTicketStatus(ticketId: string, dto: any, actorUserId: string, role: string) {
    const result = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);
      
      const oldStatus = ticket.status;
      const newStatus = dto.status;
      
      if (oldStatus === ('CLOSED' as any)) {
         throw new AppError(403, 'Cannot update a closed ticket', ErrorCodes.TICKET_CLOSED);
      }

      if (newStatus === 'REOPENED') {
         if (oldStatus !== 'RESOLVED' && oldStatus !== 'CLOSED') {
             throw new AppError(400, 'Only resolved/closed tickets can be reopened', ErrorCodes.INVALID_TRANSITION);
         }
         
         const resolvedDate = ticket.resolved_at || ticket.closed_at;
         if (resolvedDate && new Date().getTime() - new Date(resolvedDate).getTime() > 24 * 60 * 60 * 1000) {
             throw new AppError(403, 'Ticket cannot be reopened after 24 hours', ErrorCodes.REOPEN_EXPIRED);
         }
      }
      
      const updatedStatus = newStatus === 'REOPENED' ? 'IN_PROGRESS' : newStatus;
      const updatedTicket = await TicketRepository.updateStatus(tx, ticketId, updatedStatus);
      
      const eventRaw = await TicketEventRepository.insertEvent(tx, {
        ticket_id: ticketId,
        actor_user_id: actorUserId,
        event_type: 'STATUS_CHANGED',
        message: dto.message || `Status updated from ${oldStatus} to ${newStatus}`,
        metadata: { oldStatus, newStatus },
        visible_to_customer: true
      });
      const event = formatTicketEvent(eventRaw);

      const info = await TicketRepository.getCustomerContactInfo(tx, ticketId);

      let agentName = null;
      let agentEmail = null;
      if (newStatus === 'REOPENED' && ticket.current_assigned_employee_id) {
          const agent = await EmployeeRepository.findByRowId(tx, ticket.current_assigned_employee_id);
          if (agent) {
             const agentUser = await UserRepository.findById(tx, agent.user_id);
             if (agentUser) {
               agentName = agentUser.name;
               agentEmail = agentUser.email;
             }
          }
      }
      
      return { updatedTicket, ticketRowId: ticket.id, event, info, newStatus, updatedStatus, oldStatus, agentName, agentEmail };
    });

    const now = Date.now();
    const statusJobs: Array<Promise<unknown>> = [];
    if (result.updatedStatus === 'RESOLVED') {
      statusJobs.push(
        ticketAutomationQueue.add(
          'CLOSE_RESOLVED_TICKET',
          { ticketId },
          { delay: 24 * 60 * 60 * 1000, jobId: `close-resolved-${ticketId}-${now}` }
        )
      );
    }
    if (result.newStatus === 'REOPENED') {
      statusJobs.push(
        ticketAutomationQueue.add('REOPENED_TROUBLESHOOTING_UPDATE', { ticketId: result.ticketRowId }, { delay: 15 * 60 * 1000, jobId: `reopened-troubleshoot-${result.ticketRowId}-${now}` }),
        ticketAutomationQueue.add('REOPENED_FINAL_ACTIVITY_CHECK', { ticketId: result.ticketRowId }, { delay: 45 * 60 * 1000, jobId: `reopened-final-activity-${result.ticketRowId}-${now}` }),
        ticketAutomationQueue.add('REOPENED_MTTR_BREACH_ESCALATION', { ticketId: result.ticketRowId }, { delay: 4 * 60 * 60 * 1000, jobId: `reopened-mttr-breach-${result.ticketRowId}-${now}` })
      );
    }
    await enqueuePostCommit('updateTicketStatus', statusJobs);

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'TICKET_STATUS_UPDATED', ticket: result.updatedTicket, event: result.event }
    });

    publishNotificationEvent('ticket.status_changed', ticketId, actorUserId, {
      requestedStatus: result.newStatus,
      newStatus: result.updatedStatus,
      oldStatus: result.oldStatus,
    });

    if (result.info) {
      sendTicketStatusUpdateEmail({
        name: result.info.name,
        email: result.info.email,
        ticketNo: result.info.ticket_no,
        status: result.updatedStatus,
        updateType: result.newStatus,
        alternateEmail: result.info.alternate_email,
        circuitId: result.info.circuit_description
      }).catch(err => logger.error('[EMAIL] Failed to send status update email', err));

      // if (result.info.phone) {
      //   if (result.updatedStatus === 'RESOLVED') {
      //     sendTicketResolvedSms(result.info.phone, result.info.ticket_no).catch(err => logger.error('[SMS] Failed to send resolved SMS', err));
      //   } else if (result.newStatus === 'REOPENED') {
      //     sendTicketReopenedSms(result.info.phone, result.info.ticket_no).catch(err => logger.error('[SMS] Failed to send reopened SMS', err));
      //   }
      // }

      if (result.newStatus === 'REOPENED') {
          sendTicketReopenedAgentEmail({
             customerName: result.info.name,
             agentName: result.agentName || 'Helpdesk',
             agentEmail: result.agentEmail,
             ticketNo: result.info.ticket_no,
             category: result.info.category,
             circuitId: result.info.circuit_description
          }).catch(err => logger.error('[EMAIL] Failed to send ticket reopened agent email', err));
      }
    }

    return result.updatedTicket;
  }

  static async updateTicketRca(ticketId: string, rca: string, existingImages: string[], newImages: string[], actorUserId: string) {
    const result = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);
      
      if (ticket.status === 'CLOSED') {
        throw new AppError(403, 'Cannot update RCA for a closed ticket', ErrorCodes.TICKET_CLOSED);
      }

      const combinedImages = [...(existingImages || []), ...(newImages || [])];
      if (combinedImages.length > 10) {
        throw new AppError(400, 'Cannot attach more than 10 images to RCA', ErrorCodes.VALIDATION_ERROR);
      }

      let autoClosed = false;
      const fieldsToUpdate: any = { rca, rca_images: JSON.stringify(combinedImages) };

      if (ticket.status === 'RESOLVED' && ticket.resolved_at) {
        const resolvedTime = new Date(ticket.resolved_at).getTime();
        const now = Date.now();
        const hoursPassed = (now - resolvedTime) / (1000 * 60 * 60);

        if (hoursPassed >= 24) {
          fieldsToUpdate.status = 'CLOSED';
          fieldsToUpdate.closed_at = new Date();
          fieldsToUpdate.allow_customer_reply = false;
          autoClosed = true;
        }
      }

      const updatedTicket = await TicketRepository.updateFields(tx, ticketId, fieldsToUpdate);

      // Create an event for the RCA update so it's recorded in the timeline history
      const rcaEventRaw = await TicketEventRepository.insertEvent(tx, {
        ticket_id: ticketId,
        actor_user_id: actorUserId,
        event_type: 'TICKET_RCA_UPDATED',
        message: 'Root Cause Analysis submitted',
        metadata: { rca, attachments: combinedImages },
        visible_to_customer: true
      });
      const rcaEvent = formatTicketEvent(rcaEventRaw);

      let statusEvent = null;
      if (autoClosed) {
        const statusEventRaw = await TicketEventRepository.insertEvent(tx, {
          ticket_id: ticketId,
          actor_user_id: null,
          event_type: 'STATUS_CHANGED',
          message: 'Ticket automatically closed after late RCA submission.',
          metadata: { old_status: 'RESOLVED', new_status: 'CLOSED' },
          visible_to_customer: true
        });
        statusEvent = formatTicketEvent(statusEventRaw);
      }

      const info = await TicketRepository.getCustomerContactInfo(tx, ticketId);

      return { updatedTicket, info, combinedImages, autoClosed, rcaEvent, statusEvent };
    });

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'TICKET_RCA_UPDATED', rca, rca_images: result.combinedImages, event: result.rcaEvent }
    });

    if (result.autoClosed) {
      ticketEventEmitter.emit('ticket_updated', {
        ticketId,
        data: { type: 'TICKET_STATUS_UPDATED', ticket: result.updatedTicket, event: result.statusEvent }
      });
    }

    publishNotificationEvent('ticket.rca_added', ticketId, actorUserId, { autoClosed: result.autoClosed });

    if (result.info) {
      sendTicketRcaEmail({
        name: result.info.name,
        email: result.info.email,
        ticketNo: result.info.ticket_no,
        rca,
        rcaImages: result.combinedImages,
        alternateEmail: result.info.alternate_email,
        circuitId: result.info.circuit_description
      }).catch(err => logger.error('[EMAIL] Failed to send ticket RCA email', err));

      // if (result.info.phone) {
      //   sendRootCauseAnalysisSms(result.info.phone, result.info.ticket_no).catch(err => logger.error('[SMS] Failed to send RCA SMS', err));
      // }
    }

    return result.updatedTicket;
  }

  static async updateOutageDetails(ticketId: string, dto: any, actorUserId: string) {
    const updated = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);

      const updates: any = {
        problem_side: dto.problemSide,
        telco_sr_number: dto.externalTicketNo
      };
      if (ticket.status === 'OPEN') {
        updates.status = 'IN_PROGRESS';
      }

      const updatedTicket = await TicketRepository.updateFields(tx, ticketId, updates);

      // Outage event creation removed

      return updatedTicket;
    });

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'OUTAGE_DETAILS_UPDATED', ticket: updated }
    });

    publishNotificationEvent('ticket.outage', ticketId, actorUserId, {
      problemSide: dto.problemSide ?? null,
      externalTicketNo: dto.externalTicketNo ?? null,
    });

    return updated;
  }

  static async reassignTicket(ticketId: string, employeeId: string, actorUserId: string) {
    const result = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);

      if (ticket.status === 'CLOSED' || ticket.status === 'RESOLVED') {
         throw new AppError(400, 'Cannot reassign a resolved or closed ticket. Reopen it first.', ErrorCodes.VALIDATION_ERROR);
      }

      const previousEmployeeId = ticket.current_assigned_employee_id;

      const updates: any = {
        current_assigned_employee_id: employeeId
      };
      if (ticket.status === 'OPEN') {
        updates.status = 'IN_PROGRESS';
      }

      const updatedTicket = await TicketRepository.updateFields(tx, ticketId, updates);

      let agentName = 'Agent';
      let agentEmail = '';
      const agent = await EmployeeRepository.findByRowId(tx, employeeId);
      if (agent) {
         const agentUser = await UserRepository.findById(tx, agent.user_id);
         if (agentUser) {
           agentName = agentUser.name;
           agentEmail = agentUser.email;
         }
      }

      const eventRaw = await TicketEventRepository.insertEvent(tx, {
        ticket_id: ticketId,
        actor_user_id: actorUserId,
        event_type: 'TICKET_ASSIGNED',
        message: `Ticket reassigned to ${agentName}`,
        metadata: { assigned_to: employeeId },
        visible_to_customer: true
      });
      const event = formatTicketEvent(eventRaw);

      const info = await TicketRepository.getCustomerContactInfo(tx, ticketId);

      return { updatedTicket, event, info, agentName, agentEmail, previousEmployeeId };
    });

    await enqueuePostCommit('reassignTicket', [
      translationQueue.add('TRANSLATE_MESSAGE', {
        eventId: result.event.id,
        targetLang: 'hi' // Defaulting to Hindi for now
      })
    ]);

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'TICKET_ASSIGNED', ticket: result.updatedTicket, event: result.event }
    });

    publishNotificationEvent('ticket.reassigned', ticketId, actorUserId, {
      previousEmployeeId: result.previousEmployeeId != null ? String(result.previousEmployeeId) : null,
      newEmployeeId: String(employeeId),
    });

    if (result.info && result.agentEmail) {
      sendAgentReassignmentEmail({
        customerName: result.info.name,
        agentName: result.agentName,
        agentEmail: result.agentEmail,
        ticketNo: result.info.ticket_no,
        category: result.info.category,
        circuitId: result.info.circuit_description
      }).catch(err => logger.error('[EMAIL] Failed to send agent reassignment email', err));
    }

    return result.updatedTicket;
  }

  static async toggleCustomerReply(ticketId: string, allow: boolean, actorUserId: string) {
    const updatedTicket = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);

      const updated = await TicketRepository.updateFields(tx, ticketId, {
        allow_customer_reply: allow
      });

      // Reply toggle event creation removed

      return updated;
    });

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: { type: 'REPLY_TOGGLED', allow_customer_reply: allow }
    });

    return updatedTicket;
  }

  static async getEarliestTicketYear() {
    const tx = db; const client = db;
    try {
      return await TicketRepository.getEarliestTicketYear(tx);
    } finally {
      // client.release();
    }
  }

  static async listResolvedTickets(page: number, limit: number, exportAll: boolean = false, year?: number, month?: number) {
    const tx = db; const client = db;
    try {
      const pageNum = page || 1; const limitNum = limit || 10; const offset = (pageNum - 1) * limitNum;
      const { tickets, total } = await TicketRepository.findResolvedTickets(tx, limit, offset, exportAll, year, month);
      
      return {
        tickets,
        pagination: { total, pages: exportAll ? 1 : Math.ceil(total / limitNum), currentPage: page, limit }
      };
    } finally {
      // client.release();
    }
  }

  static async updateTicketRating(ticketId: string, rating: number, feedback: string, actorUserId: string) {
    const updated = await db.transaction(async (tx) => {
      const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
      if (!ticket) throw new AppError(404, 'Ticket not found', ErrorCodes.TICKET_NOT_FOUND);
      
      if (ticket.status !== 'CLOSED' && ticket.status !== 'RESOLVED') {
        throw new AppError(400, 'Only resolved or closed tickets can be rated.', ErrorCodes.INVALID_TICKET_STATE);
      }

      if (!await TicketRepository.checkCustomerOwnership(tx, ticket.customer_id, actorUserId)) {
         throw new AppError(403, 'You do not have access to rate this ticket', ErrorCodes.FORBIDDEN);
      }

      const updatedTicket = await TicketRepository.updateFields(tx, ticketId, {
        rating,
        rating_feedback: feedback
      });

      return updatedTicket;
    });

    ticketEventEmitter.emit('ticket_updated', {
      ticketId,
      data: {
        type: 'TICKET_RATING_UPDATED',
        rating,
        rating_feedback: feedback
      }
    });

    publishNotificationEvent('ticket.rated', ticketId, actorUserId, { rating });

    return updated;
  }
}
