import { Router } from 'express';
import { userController } from '../controllers/userController.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

router.get('/joined-events', authenticateToken, userController.getJoinedEvents);
router.get('/manage-events', authenticateToken, userController.getManagedEvents);
router.get('/favorites', authenticateToken, userController.getFavorites);
router.put('/profile', authenticateToken, userController.updateProfile);

export default router;
