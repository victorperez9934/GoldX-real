import rateLimit from "express-rate-limit";

const rateLimitBody = (message: string) => ({
  error: {
    code: "RATE_LIMITED",
    message,
  },
});

export const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimitBody("Too many requests. Try again later."),
});

export const walletLinkRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimitBody("Too many wallet-link attempts. Try again later."),
});

export const premiumPaymentRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimitBody("Too many premium payment checks. Try again later."),
});

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: rateLimitBody("Too many authentication attempts. Try again later."),
});
