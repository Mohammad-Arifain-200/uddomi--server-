import rateLimit from 'express-rate-limit';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many authentication requests. Please wait a few minutes and try again.',
  },
});

export const imageValidationRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    errorTitle: 'Rate Limit Exceeded',
    errorMessage: 'Too many photo verification requests. Please wait a moment and try again.',
  },
});
