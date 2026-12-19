import { sql } from 'drizzle-orm';
import { EmployeeRepository } from '../repositories/employee.repository.js';
import { TicketRepository } from '../repositories/ticket.repository.js';
import { logger } from '../lib/logger.js';

/**
 * Transaction-scoped Postgres advisory lock namespaces.
 * STRICT LOCK ORDERING (deadlock prevention): CIRCUIT_DEDUP (1001) -> CATEGORY_ASSIGN (1002).
 */
export const ADVISORY_LOCK_NS = {
  CIRCUIT_DEDUP: 1001,
  CATEGORY_ASSIGN: 1002,
} as const;

export interface SelectedAgent {
  employeeId: string;
  userId: string;
  name: string;
  email: string | null;
  source: 'recent_customer_category' | 'least_active_load';
}

export class AssignmentService {
  /**
   * Selects the best active support agent BEFORE inserting a new ticket so the ticket can be
   * written once with its final assigned agent and status (no redundant INSERT -> FOR UPDATE -> UPDATE).
   * Acquires a per-category advisory xact lock to prevent thundering-herd skew under concurrent bursts.
   */
  static async selectAgentForNewTicket(
    tx: any,
    customerId: string,
    categoryId: string
  ): Promise<SelectedAgent | null> {
    const parsedCategoryId = parseInt(categoryId, 10);
    if (isNaN(parsedCategoryId)) {
      logger.warn('[ASSIGNMENT] Invalid categoryId for agent selection', { customerId, categoryId });
      return null;
    }

    // Serialize agent load calculation per category within this transaction (~1-2ms on localhost)
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${ADVISORY_LOCK_NS.CATEGORY_ASSIGN}, ${parsedCategoryId})`);

    const recentAgent = await TicketRepository.findRecentActiveAgentForCustomerAndCategory(
      tx,
      customerId,
      categoryId
    );
    if (recentAgent) {
      return {
        employeeId: recentAgent.employeeId,
        userId: recentAgent.userId,
        name: recentAgent.name,
        email: recentAgent.email,
        source: 'recent_customer_category',
      };
    }

    const bestAgent = await EmployeeRepository.findBestAgentForCategory(tx, categoryId);
    if (bestAgent) {
      return {
        employeeId: bestAgent.employee_id,
        userId: bestAgent.user_id ?? '',
        name: bestAgent.name ?? 'Agent',
        email: bestAgent.email ?? null,
        source: 'least_active_load',
      };
    }

    return null;
  }

  static async assignAgentAutomatically(tx: any, ticketId: string, categoryId: string): Promise<string | null> {
    let assignedEmployeeId: string | null = null;
    
    // 1. Lock the ticket
    const ticket = await TicketRepository.findByIdForUpdate(tx, ticketId);
    if (!ticket) {
      throw new Error(`Ticket ${ticketId} not found`);
    }

    if (ticket.current_assigned_employee_id) {
      logger.info(`Ticket ${ticketId} is already assigned.`);
      return ticket.current_assigned_employee_id;
    }

    // 2. Check for recent ticket by same customer and same category today
    const recentAgentId = await TicketRepository.findRecentAssignedAgentForCustomerAndCategory(
      tx,
      String(ticket.customer_id),
      categoryId,
      ticketId
    );

    if (recentAgentId) {
      assignedEmployeeId = recentAgentId;
      logger.info(`Assigning to recent agent ${assignedEmployeeId} for Ticket ${ticketId} based on today's history.`);
    } else {
      // 3. Find best agent (least active tickets in OPEN/IN_PROGRESS/ESCALATED) for this category
      const bestAgent = await EmployeeRepository.findBestAgentForCategory(tx, categoryId);
      if (bestAgent) {
        assignedEmployeeId = bestAgent.employee_id;
      } else {
        logger.warn(`No suitable agent found for Ticket ${ticketId} in category ${categoryId}`);
      }
    }

    if (assignedEmployeeId) {
      // 4. Assign the ticket
      const updates: any = {
        current_assigned_employee_id: assignedEmployeeId
      };
      if (ticket.status === 'OPEN') {
        updates.status = 'IN_PROGRESS';
      }
      await TicketRepository.updateFields(tx, ticketId, updates);

      logger.info(`Assigned Ticket ${ticketId} to Employee ${assignedEmployeeId}`);
    }
    
    return assignedEmployeeId;
  }
}
