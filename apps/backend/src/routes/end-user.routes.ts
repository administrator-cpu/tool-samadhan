import { Router } from 'express';
import { EndUserController } from '../controllers/end-user.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { UserRole } from '../types/dto.js';

const router = Router();

router.use(requireAuth, requireRole([UserRole.END_USER]));

router.get('/overview', EndUserController.getOverview);
router.get('/wifi', EndUserController.getWifi);
router.get('/usage', EndUserController.getUsage);
router.get('/plans', EndUserController.getPlans);
router.get('/bills', EndUserController.getBills);
router.get('/payments', EndUserController.getPayments);
router.get('/invoices/:invoiceId/pdf', EndUserController.downloadInvoicePdf);
router.post('/payment-link', EndUserController.createPaymentLink);
router.get('/kyc', EndUserController.getKyc);
router.get('/kyc/documents/:docId/file', EndUserController.streamKycDocument);
router.post('/refresh-line', EndUserController.refreshLine);
router.post('/mac-reset', EndUserController.macReset);

export default router;
