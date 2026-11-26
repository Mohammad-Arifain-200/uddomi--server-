import { Request, Response } from 'express';
import { verifyImageUrlOnServer } from '../utils/ssrfImageValidator.js';

export const imageController = {
  validateImage: async (req: Request, res: Response): Promise<void> => {
    const rawUrl = req.body?.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({
        valid: false,
        errorTitle: 'Invalid Image Input',
        errorMessage: 'Image URL must be a non-empty string.',
      });
      return;
    }

    const result = await verifyImageUrlOnServer(rawUrl.trim());
    res.status(200).json(result);
  },
};
