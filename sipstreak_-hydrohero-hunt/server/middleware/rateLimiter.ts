import rateLimit from 'express-rate-limit';

/**
 * Rate limiter protecting write endpoints (POST/PUT/DELETE) against automated floods
 * while keeping normal hydration logging responsive.
 */
export const writeRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this client. Please wait a moment before logging again.',
  },
});
