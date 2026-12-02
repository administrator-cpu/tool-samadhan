import { Router } from 'express';
import { TicketController } from '../controllers/ticket.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { UserRole } from '../types/dto.js';
import { validateCreateTicket, validateUpdateStatus, validateAddEvent, validateUpdateRca, validateUpdateOutage, validateReassign, validateToggleReply, validateRateTicket } from '../middleware/validators/ticket.validator.js';

import { parseTicketEventUpload, parseTicketCreationUpload } from '../middleware/multipart.middleware.js';

const router = Router();

router.use(requireAuth);

// Base operations
router.post('/', parseTicketCreationUpload, validateCreateTicket, TicketController.createTicket);
router.get('/', TicketController.getTickets);

// Dashboard Stats
router.get('/stats', requireRole([UserRole.ADMIN, UserRole.SALES]), TicketController.getAdminStats);
router.get('/admin-dristhi', requireRole([UserRole.ADMIN]), TicketController.getAdminDristhi);
router.get('/agent-stats', requireRole([UserRole.SUPPORT_AGENT]), TicketController.getAgentStats);
router.get('/customer-metrics', requireRole([UserRole.USER, UserRole.END_USER]), TicketController.getCustomerMetrics);

// Resolved Export
router.get('/resolved', requireRole([UserRole.ADMIN]), TicketController.getResolvedTicketsExport);
router.get('/earliest-year', requireRole([UserRole.ADMIN]), TicketController.getEarliestTicketYear);

// Ticket Details & Timeline
router.get('/:id', TicketController.getTicketTimeline);

// Ticket Actions
router.post('/:id/events', parseTicketEventUpload, validateAddEvent, TicketController.addTicketEvent);

router.patch(
  '/:id/status',
  requireRole([UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.USER, UserRole.END_USER, UserRole.SALES]),
  validateUpdateStatus,
  TicketController.updateTicketStatus
);

router.patch(
  '/:id/rca',
  requireRole([UserRole.SUPPORT_AGENT, UserRole.ADMIN]),
  parseTicketEventUpload,
  validateUpdateRca,
  TicketController.updateTicketRca
);

router.patch(
  '/:id/outage',
  requireRole([UserRole.SUPPORT_AGENT, UserRole.ADMIN]),
  validateUpdateOutage,
  TicketController.updateOutageDetails
);

router.post(
  '/:id/reassign',
  requireRole([UserRole.ADMIN, UserRole.SUPPORT_AGENT]),
  validateReassign,
  TicketController.reassignTicket
);

router.patch(
  '/:id/reply-status',
  requireRole([UserRole.SUPPORT_AGENT, UserRole.ADMIN]),
  validateToggleReply,
  TicketController.toggleCustomerReply
);

router.post(
  '/:id/rate',
  requireRole([UserRole.USER, UserRole.END_USER]),
  validateRateTicket,
  TicketController.rateTicket
);

export default router;
