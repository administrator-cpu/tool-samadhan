import { Router } from 'express';
import { EndUserController } from '../controllers/end-user.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.middleware.js';
import { UserRole } from '../types/dto.js';

const router = Router();

router.use(requireAuth, requireRole([UserRole.END_USER]));

router.get('/overview', EndUserController.getOverview);
router.get('/payments', EndUserController.getPayments);

export default router;
