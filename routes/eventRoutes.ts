import { Router } from 'express';
import { eventController } from '../controllers/eventController.js';
import { authenticateToken } from '../middleware/auth.js';

const router = Router();

router.get('/', eventController.getEvents);
router.get('/:id', eventController.getEventById);
router.post('/', authenticateToken, eventController.createEvent);
router.put('/:id', authenticateToken, eventController.updateEvent);
router.delete('/:id', authenticateToken, eventController.deleteEvent);
router.post('/:id/join', authenticateToken, eventController.joinEvent);
router.delete('/:id/leave', authenticateToken, eventController.leaveEvent);
router.post('/:id/favorite', authenticateToken, eventController.toggleFavorite);

export default router;
