"use strict";
const MAX = parseInt(process.env.MAX_CODE_LENGTH) || 50_000;

// Prompt injection patterns to strip from non-code fields
const INJECTION_PATTERNS = [
  /\[SYSTEM\]/gi,
  /\[INST\]/gi,
  /ignore\s+(?:all\s+)?previous\s+instructions?/gi,
  /you\s+are\s+now\s+(?:a|an)\s+/gi,
  /disregard\s+(?:your|the)\s+/gi,
  /jailbreak/gi,
  /\bDAN\b/g,
];

function sanitizeForPrompt(text) {
  if (typeof text !== "string") return "";
  let s = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
  for (const p of INJECTION_PATTERNS) s = s.replace(p, "[BLOCKED]");
  return s;
}

function validateCodeBody(req, res, next) {
  const { code } = req.body;

  if (code === undefined || code === null)
    return res.status(400).json({ error: "Missing field: 'code'" });
  if (typeof code !== "string")
    return res.status(400).json({ error: "'code' must be a string" });
  if (code.length > MAX)
    return res.status(413).json({ error: `Code exceeds ${MAX.toLocaleString()} character limit` });

  // Sanitise auxiliary string fields
  for (const f of ["runtimeError"]) {
    if (req.body[f] !== undefined) {
      req.body[f] = sanitizeForPrompt(String(req.body[f]).slice(0, 3000));
    }
  }

  // Clamp numeric fields
  for (const f of ["cursorLine", "cursorCol"]) {
    if (req.body[f] !== undefined) {
      const n = parseInt(req.body[f], 10);
      req.body[f] = isNaN(n) ? 0 : Math.max(0, Math.min(n, 100_000));
    }
  }

  if (req.body.isPartial !== undefined)
    req.body.isPartial = Boolean(req.body.isPartial);

  if (req.body.markers !== undefined) {
    if (!Array.isArray(req.body.markers)) {
      req.body.markers = [];
    } else {
      req.body.markers = req.body.markers.slice(0, 100).map(m => ({
        type   : typeof m.type    === "string" ? m.type.slice(0, 20)    : "error",
        line   : typeof m.line    === "number" ? Math.max(1, m.line)     : 1,
        col    : typeof m.col     === "number" ? Math.max(0, m.col)      : 0,
        endLine: typeof m.endLine === "number" ? m.endLine               : m.line || 1,
        endCol : typeof m.endCol  === "number" ? m.endCol                : 999,
        message: typeof m.message === "string" ? m.message.slice(0, 300): "",
        source : typeof m.source  === "string" ? m.source.slice(0, 30)  : "unknown",
      }));
    }
  }

  next();
}

module.exports = { validateCodeBody, sanitizeForPrompt };
