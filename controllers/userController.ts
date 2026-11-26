/// <reference path="../types/express.d.ts" />
import { Request, Response } from 'express';
import { dbManager } from '../config/db.js';
import {
  resolveAndValidatePublicUrl,
  validateDataImagePayload,
} from '../utils/ssrfImageValidator.js';

export const userController = {
  getJoinedEvents: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized: Please log in.' });
        return;
      }
      const events = await dbManager.getJoinedEvents(req.user.email);
      res.status(200).json(events);
    } catch (err: any) {
      console.error('getJoinedEvents error:', err?.message || err);
      res.status(500).json({ error: 'Failed to fetch joined events.' });
    }
  },

  getManagedEvents: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized: Please log in.' });
        return;
      }
      const events = await dbManager.getManagedEvents(req.user.id, req.user.email);
      res.status(200).json(events);
    } catch (err: any) {
      console.error('getManagedEvents error:', err?.message || err);
      res.status(500).json({ error: 'Failed to fetch user events.' });
    }
  },

  getFavorites: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized: Please log in.' });
        return;
      }
      const favoriteEventIds = await dbManager.getFavorites(req.user.id, req.user.email);
      res.status(200).json({ favoriteEventIds });
    } catch (err: any) {
      console.error('getFavorites error:', err?.message || err);
      res.status(500).json({ error: 'Failed to fetch favorites.' });
    }
  },

  updateProfile: async (req: Request, res: Response): Promise<void> => {
    try {
      if (!req.user) {
        res.status(401).json({ error: 'Unauthorized: Please log in.' });
        return;
      }

      const rawName = req.body?.name;
      if (typeof rawName !== 'string' || !rawName.trim()) {
        res.status(400).json({ error: 'Name is required and must be a non-empty string.' });
        return;
      }

      let cleanPhoto: string | undefined;
      const rawPhoto = req.body?.photoURL;
      if (rawPhoto !== undefined && rawPhoto !== null && rawPhoto !== '') {
        if (typeof rawPhoto !== 'string') {
          res.status(400).json({ error: 'Profile photo URL must be a valid string.' });
          return;
        }
        const trimmedPhoto = rawPhoto.trim();
        if (trimmedPhoto.startsWith('data:')) {
          const check = validateDataImagePayload(trimmedPhoto, 3.5 * 1024 * 1024);
          if (!check.valid) {
            res.status(400).json({ error: check.errorMessage });
            return;
          }
        } else if (
          !(
            trimmedPhoto.startsWith('/assets/') &&
            !trimmedPhoto.includes('..') &&
            /^\/assets\/[a-zA-Z0-9/_-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(trimmedPhoto)
          )
        ) {
          const urlCheck = await resolveAndValidatePublicUrl(trimmedPhoto);
          if (!urlCheck.valid) {
            res.status(400).json({ error: urlCheck.errorMessage });
            return;
          }
        }
        cleanPhoto = trimmedPhoto;
      }

      const updatedUser = await dbManager.updateUserProfile({
        userId: req.user.id,
        authUserId: req.user.authUserId,
        email: req.user.email,
        name: rawName.trim(),
        photoURL: cleanPhoto,
      });

      res.status(200).json({ user: updatedUser });
    } catch (err: any) {
      console.error('updateProfile error:', err?.message || err);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  },
};
