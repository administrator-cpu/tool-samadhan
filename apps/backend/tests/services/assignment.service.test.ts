import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AssignmentService } from '../../src/services/assignment.service.js';
import { TicketRepository } from '../../src/repositories/ticket.repository.js';
import { EmployeeRepository } from '../../src/repositories/employee.repository.js';

// Mock the repositories natively with vi
vi.mock('../../src/repositories/ticket.repository.js');
vi.mock('../../src/repositories/employee.repository.js');

describe('AssignmentService', () => {
  let mockClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    
    // Create a mock DB client
    mockClient = {
      query: vi.fn(),
      release: vi.fn(),
    } as any;
  });

  describe('assignAgentAutomatically', () => {
    it('should throw an error if the ticket is not found', async () => {
      vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue(null);

      await expect(
        AssignmentService.assignAgentAutomatically(mockClient, '123', 'cat-1')
      ).rejects.toThrow('Ticket 123 not found');
    });

    it('should return the assigned employee ID immediately if ticket is already assigned', async () => {
      vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
        id: '123',
        current_assigned_employee_id: 'emp-99'
      } as any);

      const result = await AssignmentService.assignAgentAutomatically(mockClient, '123', 'cat-1');
      
      expect(result).toBe('emp-99');
      // Ensure we didn't try to find a new agent
      expect(EmployeeRepository.findBestAgentForCategory).not.toHaveBeenCalled();
    });

    it('should assign the best agent and update the ticket if an agent is found', async () => {
      vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
        id: '123',
        current_assigned_employee_id: null
      } as any);

      vi.mocked(EmployeeRepository.findBestAgentForCategory).mockResolvedValue({
        employee_id: 'emp-42'
      });

      const result = await AssignmentService.assignAgentAutomatically(mockClient, '123', 'cat-1');

      expect(result).toBe('emp-42');
      expect(TicketRepository.updateFields).toHaveBeenCalledWith(mockClient, '123', {
        current_assigned_employee_id: 'emp-42'
      });
    });

    it('should return null if no suitable agent is found', async () => {
      vi.mocked(TicketRepository.findByIdForUpdate).mockResolvedValue({
        id: '123',
        current_assigned_employee_id: null
      } as any);

      // No agents available
      vi.mocked(EmployeeRepository.findBestAgentForCategory).mockResolvedValue(null);

      const result = await AssignmentService.assignAgentAutomatically(mockClient, '123', 'cat-1');

      expect(result).toBeNull();
      expect(TicketRepository.updateFields).not.toHaveBeenCalled();
    });
  });

  describe('selectAgentForNewTicket', () => {
    it('acquires per-category advisory lock and prefers recent active agent for same customer + category', async () => {
      const mockTx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
      vi.mocked(TicketRepository.findRecentActiveAgentForCustomerAndCategory).mockResolvedValue({
        employeeId: 'emp-7',
        userId: 'u-7',
        name: 'Recent Agent',
        email: 'recent@example.com',
      });

      const result = await AssignmentService.selectAgentForNewTicket(mockTx, 'c-1', '3');

      expect(mockTx.execute).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        employeeId: 'emp-7',
        userId: 'u-7',
        name: 'Recent Agent',
        email: 'recent@example.com',
        source: 'recent_customer_category',
      });
      expect(EmployeeRepository.findBestAgentForCategory).not.toHaveBeenCalled();
    });

    it('falls back to least-loaded active agent when no recent agent exists today', async () => {
      const mockTx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
      vi.mocked(TicketRepository.findRecentActiveAgentForCustomerAndCategory).mockResolvedValue(null);
      vi.mocked(EmployeeRepository.findBestAgentForCategory).mockResolvedValue({
        employee_id: 'emp-42',
        user_id: 'u-42',
        name: 'Best Agent',
        email: 'best@example.com',
      });

      const result = await AssignmentService.selectAgentForNewTicket(mockTx, 'c-1', '3');

      expect(mockTx.execute).toHaveBeenCalledTimes(1);
      expect(result).toEqual({
        employeeId: 'emp-42',
        userId: 'u-42',
        name: 'Best Agent',
        email: 'best@example.com',
        source: 'least_active_load',
      });
    });

    it('returns null when no active agent is mapped to the category', async () => {
      const mockTx = { execute: vi.fn().mockResolvedValue({ rows: [] }) };
      vi.mocked(TicketRepository.findRecentActiveAgentForCustomerAndCategory).mockResolvedValue(null);
      vi.mocked(EmployeeRepository.findBestAgentForCategory).mockResolvedValue(null);

      const result = await AssignmentService.selectAgentForNewTicket(mockTx, 'c-1', '3');

      expect(result).toBeNull();
    });

    it('returns null without locking when categoryId is non-numeric', async () => {
      const mockTx = { execute: vi.fn() };

      const result = await AssignmentService.selectAgentForNewTicket(mockTx, 'c-1', 'invalid');

      expect(result).toBeNull();
      expect(mockTx.execute).not.toHaveBeenCalled();
    });
  });
});
