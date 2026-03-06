"use strict";
const rateLimit = require("express-rate-limit");

const json = (msg) => ({ error: msg });

const globalLimiter = rateLimit({
  windowMs: 60_000, max: 300,
  standardHeaders: true, legacyHeaders: false,
  message: json("Too many requests."),
});

const validateLimiter = rateLimit({
  windowMs: parseInt(process.env.VALIDATE_RATE_LIMIT_WINDOW_MS) || 60_000,
  max:      parseInt(process.env.VALIDATE_RATE_LIMIT_MAX)        || 60,
  standardHeaders: true, legacyHeaders: false,
  message: json("Validation rate limit reached. Wait a moment."),
});

const aiLimiter = rateLimit({
  windowMs: parseInt(process.env.AI_RATE_LIMIT_WINDOW_MS) || 60_000,
  max:      parseInt(process.env.AI_RATE_LIMIT_MAX)        || 15,
  standardHeaders: true, legacyHeaders: false,
  message: json("AI analysis rate limit reached. Please wait before retrying."),
});

module.exports = { globalLimiter, validateLimiter, aiLimiter };
