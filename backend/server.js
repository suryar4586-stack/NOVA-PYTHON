"use strict";
require("dotenv").config();

const express = require("express");
const cors    = require("cors");
const helmet  = require("helmet");
const morgan  = require("morgan");

const healthRouter   = require("./routes/health");
const validateRouter = require("./routes/validate");
const aiRouter       = require("./routes/ai");
const { globalLimiter }  = require("./middleware/rateLimiter");
const { requestLogger }  = require("./middleware/requestLogger");

const app  = express();
const PORT = parseInt(process.env.PORT) || 3001;

// ── Security headers ──────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));

// ── CORS ──────────────────────────────────────────────────
const allowed = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",").map(s => s.trim());

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowed.includes(origin)) return cb(null, true);
    cb(new Error(`CORS: ${origin} not allowed`));
  },
  methods: ["GET", "POST", "OPTIONS"],
}));

// ── Body parsing ──────────────────────────────────────────
app.use(express.json({ limit: "64kb", strict: true }));

// ── Logging ───────────────────────────────────────────────
if (process.env.NODE_ENV !== "production") app.use(morgan("dev"));
app.use(requestLogger);

// ── Global rate limiter ───────────────────────────────────
app.use(globalLimiter);

// ── Routes ────────────────────────────────────────────────
app.use("/api/health",   healthRouter);
app.use("/api/validate", validateRouter);
app.use("/api/ai",       aiRouter);

// ── 404 ───────────────────────────────────────────────────
app.use((req, res) =>
  res.status(404).json({ error: `${req.method} ${req.path} not found` })
);

// ── Global error handler ──────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err.status || 500;
  if (process.env.NODE_ENV !== "production") console.error(err);
  res.status(status).json({ error: err.message || "Internal server error" });
});

// ── Boot ──────────────────────────────────────────────────
app.listen(PORT, "0.0.0.0", () => {
  const key = process.env.OPENROUTER_API_KEY;
  console.log("\n╔══════════════════════════════════════════╗");
  console.log("║        IntelliCode  —  Backend           ║");
  console.log("╠══════════════════════════════════════════╣");
  console.log(`║  Port    : ${String(PORT).padEnd(30)} ║`);
  console.log(`║  Env     : ${(process.env.NODE_ENV||"dev").padEnd(30)} ║`);
  console.log(`║  Model   : ${(process.env.OPENROUTER_DEFAULT_MODEL||"not set").padEnd(30)} ║`);
  console.log(`║  AI Key  : ${(key && key !== "your_openrouter_api_key_here" ? "configured ✓" : "MISSING ✗").padEnd(30)} ║`);
  console.log("╚══════════════════════════════════════════╝\n");
});

module.exports = app;
