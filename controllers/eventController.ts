/// <reference path="../types/express.d.ts" />
import { Request, Response } from 'express';
import { dbManager } from '../config/db.js';
import { validateFutureEventDateOnServer } from '../utils/validation.js';
import {
  resolveAndValidatePublicUrl,
  validateDataImagePayload,
} from '../utils/ssrfImageValidator.js';

const DEFAULT_EVENT_THUMBNAIL =
  'https://images.unsplash.com/photo-1618477461853-cf6ed80faba5?auto=format&fit=crop&w=1200&q=80';

async function validateEventThumbnailInput(raw: unknown): Promise<{
  valid: boolean;
  value?: string;
  message?: string;
}> {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: DEFAULT_EVENT_THUMBNAIL };
  }
  if (typeof raw !== 'string') {
    return { valid: false, message: 'Event cover image must be a valid URL string.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: true, value: DEFAULT_EVENT_THUMBNAIL };
  }
  if (
    trimmed.startsWith('/assets/') &&
    !trimmed.includes('..') &&
    /^\/assets\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(trimmed)
  ) {
    return { valid: true, value: trimmed };
  }
  if (trimmed.startsWith('data:')) {
    const check = validateDataImagePayload(trimmed);
    return check.valid
      ? { valid: true, value: trimmed }
      : { valid: false, message: check.errorMessage };
  }
  const urlCheck = await resolveAndValidatePublicUrl(trimmed);
  return urlCheck.valid
    ? { valid: true, value: trimmed }
    : { valid: false, message: urlCheck.errorMessage };
}

export const eventController = {
  getEvents: async (req: Request, res: Response): Promise<void> => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? parseInt(req.query.limit, 10) : 0;
      const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : 0;
      const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const onlyUpcoming =
        typeof req.query.onlyUpcoming === 'string'
          ? req.query.onlyUpcoming.toLowerCase() !== 'false'
          : true;

      const events = await dbManager.getEvents({
        limit,
        category,
        search,
        onlyUpcoming,
      });

      res.status(200).json(events);
    } catch (err: any) {
      console.error('getEvents error:', err?.message || err);
      res.status(500).json({ error: 'Failed to load events from the server.' });
    }
  },

  getEventById: async (req: Request, res: Response): Promise<void> => {
    try {
      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      if (!id) {
        res.status(400).json({ error: 'Invalid event ID.' });
        return;
      }

      const event = await dbManager.getEventById(id);
      if (!event) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      res.status(200).json(event);
    } catch (err: any) {
      console.error('getEventById error:', err?.message || err);
      res.status(500).json({ error: 'Failed to load event details from database.' });
    }
  },

  createEvent: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to create an event.' });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const eventType = typeof body.eventType === 'string' && body.eventType.trim()
        ? body.eventType.trim()
        : 'Community';
      const date = typeof body.date === 'string' ? body.date.trim() : '';
      const time =
        typeof body.time === 'string' && body.time.trim()
          ? body.time.trim()
          : '9:00 AM - 1:00 PM';
      const location = typeof body.location === 'string' ? body.location.trim() : '';
      const description = typeof body.description === 'string' ? body.description.trim() : '';

      if (!title) {
        res.status(400).json({ error: 'Event title is required.' });
        return;
      }

      const dateCheck = validateFutureEventDateOnServer(date);
      if (!dateCheck.valid) {
        res.status(400).json({ error: dateCheck.message || 'Invalid event date.' });
        return;
      }

      if (!location) {
        res.status(400).json({ error: 'Event location is required.' });
        return;
      }

      if (description.length < 20) {
        res.status(400).json({
          error: 'Please provide a descriptive explanation (minimum 20 characters).',
        });
        return;
      }

      const thumbCheck = await validateEventThumbnailInput(body.thumbnail);
      if (!thumbCheck.valid) {
        res.status(400).json({ error: thumbCheck.message || 'Invalid cover image.' });
        return;
      }

      const parsedCapacity = Number(body.capacity);
      const capacity =
        Number.isFinite(parsedCapacity) && parsedCapacity > 0
          ? Math.min(Math.round(parsedCapacity), 10000)
          : 50;

      const whatToBring = Array.isArray(body.whatToBring)
        ? body.whatToBring.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [
            'Comfortable work attire & closed-toe shoes',
            'Reusable water bottle',
            'Enthusiastic spirit to help neighbors',
          ];

      const impactStatement =
        typeof body.impactStatement === 'string' && body.impactStatement.trim()
          ? body.impactStatement.trim()
          : 'Every volunteer hour directly benefits neighbors in need and strengthens our local community ties.';

      const event = await dbManager.createEvent({
        title,
        eventType,
        date,
        time,
        location,
        thumbnail: thumbCheck.value || DEFAULT_EVENT_THUMBNAIL,
        description,
        capacity,
        creatorEmail: user.email.toLowerCase(),
        creatorName: user.name,
        creatorId: user.id,
        organizerId: user.id,
        whatToBring,
        impactStatement,
      });

      res.status(201).json({ event });
    } catch (err: any) {
      console.error('createEvent error:', err?.message || err);
      res.status(500).json({ error: 'Failed to create event in database.' });
    }
  },

  updateEvent: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to update events.' });
        return;
      }

      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const existing = await dbManager.getEventById(id);
      if (!existing) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      const isOwner =
        existing.organizerId === user.id ||
        existing.creatorId === user.id ||
        existing.creatorEmail.toLowerCase() === user.email.toLowerCase();

      if (!isOwner) {
        res.status(403).json({
          error: 'Forbidden: You can only edit events created by yourself.',
        });
        return;
      }

      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, any>;
      const updates: Record<string, any> = {};

      if (body.title !== undefined) {
        if (typeof body.title !== 'string' || !body.title.trim()) {
          res.status(400).json({ error: 'Event title cannot be empty.' });
          return;
        }
        updates.title = body.title.trim();
      }

      if (body.eventType !== undefined) {
        if (typeof body.eventType !== 'string' || !body.eventType.trim()) {
          res.status(400).json({ error: 'Event type must be a valid category.' });
          return;
        }
        updates.eventType = body.eventType.trim();
      }

      if (body.date !== undefined) {
        const dateCheck = validateFutureEventDateOnServer(body.date);
        if (!dateCheck.valid) {
          res.status(400).json({ error: dateCheck.message || 'Invalid event date.' });
          return;
        }
        updates.date = body.date.trim();
      }

      if (body.time !== undefined && typeof body.time === 'string' && body.time.trim()) {
        updates.time = body.time.trim();
      }

      if (body.location !== undefined) {
        if (typeof body.location !== 'string' || !body.location.trim()) {
          res.status(400).json({ error: 'Event location cannot be empty.' });
          return;
        }
        updates.location = body.location.trim();
      }

      if (body.description !== undefined) {
        if (typeof body.description !== 'string' || body.description.trim().length < 20) {
          res.status(400).json({
            error: 'Please provide a descriptive explanation (minimum 20 characters).',
          });
          return;
        }
        updates.description = body.description.trim();
      }

      if (body.thumbnail !== undefined) {
        const thumbCheck = await validateEventThumbnailInput(body.thumbnail);
        if (!thumbCheck.valid) {
          res.status(400).json({ error: thumbCheck.message || 'Invalid thumbnail image.' });
          return;
        }
        updates.thumbnail = thumbCheck.value;
      }

      const updated = await dbManager.updateEvent(id, updates);
      if (!updated) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      res.status(200).json({ event: updated });
    } catch (err: any) {
      console.error('updateEvent error:', err?.message || err);
      res.status(500).json({ error: 'Failed to update event details.' });
    }
  },

  deleteEvent: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to delete events.' });
        return;
      }

      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const existing = await dbManager.getEventById(id);
      if (!existing) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      const isOwner =
        existing.organizerId === user.id ||
        existing.creatorId === user.id ||
        existing.creatorEmail.toLowerCase() === user.email.toLowerCase();

      if (!isOwner) {
        res.status(403).json({
          error: 'Forbidden: You can only delete events created by yourself.',
        });
        return;
      }

      await dbManager.deleteEvent(id);
      res.status(200).json({ success: true });
    } catch (err: any) {
      console.error('deleteEvent error:', err?.message || err);
      res.status(500).json({ error: 'Failed to delete event from database.' });
    }
  },

  joinEvent: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to join events.' });
        return;
      }

      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const result = await dbManager.joinEvent(id, user.email);
      if (result.error) {
        res.status(result.status || 400).json({ error: result.error });
        return;
      }

      res.status(200).json({ event: result.event });
    } catch (err: any) {
      console.error('joinEvent error:', err?.message || err);
      res.status(500).json({ error: 'Failed to join event.' });
    }
  },

  leaveEvent: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to update participation.' });
        return;
      }

      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const updated = await dbManager.leaveEvent(id, user.email);
      if (!updated) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      res.status(200).json({ event: updated });
    } catch (err: any) {
      console.error('leaveEvent error:', err?.message || err);
      res.status(500).json({ error: 'Failed to cancel participation.' });
    }
  },

  toggleFavorite: async (req: Request, res: Response): Promise<void> => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized: Please log in to save favorites.' });
        return;
      }

      const id = typeof req.params.id === 'string' ? req.params.id.trim() : '';
      const existing = await dbManager.getEventById(id);
      if (!existing) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      const result = await dbManager.toggleFavorite(id, user.id, user.email);
      res.status(200).json(result);
    } catch (err: any) {
      console.error('toggleFavorite error:', err?.message || err);
      res.status(500).json({ error: 'Failed to update favorite status.' });
    }
  },
};
