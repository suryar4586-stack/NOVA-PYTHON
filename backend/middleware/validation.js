// middleware/validation.js
// ─────────────────────────────────────────────────────────────
//  Request validation and sanitization middleware.
//  Runs before any route handler that accepts code payloads.
// ─────────────────────────────────────────────────────────────

const MAX_CODE_LENGTH = 50_000; // ~1000 lines of code max

/**
 * validateCodePayload
 * Validates that `code` field is present, is a string, and within size limits.
 * Also strips any obvious prompt-injection attempts from non-code fields.
 */
function validateCodePayload(req, res, next) {
  const { code } = req.body;

  // Must have code field
  if (code === undefined || code === null) {
    return res.status(400).json({ error: "Missing required field: code" });
  }

  // Must be a string
  if (typeof code !== "string") {
    return res.status(400).json({ error: "Field 'code' must be a string" });
  }

  // Size limit
  if (code.length > MAX_CODE_LENGTH) {
    return res.status(413).json({
      error: `Code exceeds maximum length of ${MAX_CODE_LENGTH} characters`,
    });
  }

  // Sanitize optional string fields to prevent prompt injection
  // These are fields that get embedded into AI prompts as metadata
  const stringFields = ["runtimeError"];
  for (const field of stringFields) {
    if (req.body[field] !== undefined) {
      if (typeof req.body[field] !== "string") {
        req.body[field] = String(req.body[field]);
      }
      // Cap size of auxiliary fields
      if (req.body[field].length > 2000) {
        req.body[field] = req.body[field].slice(0, 2000) + "\n[truncated]";
      }
      // Strip potential prompt injection patterns from non-code fields
      req.body[field] = req.body[field]
        .replace(/\[SYSTEM\]/gi, "[REDACTED]")
        .replace(/\[INST\]/gi,   "[REDACTED]")
        .replace(/ignore previous instructions/gi, "[REDACTED]");
    }
  }

  // Validate numeric fields
  for (const numField of ["cursorLine", "cursorCol"]) {
    if (req.body[numField] !== undefined) {
      const parsed = parseInt(req.body[numField], 10);
      req.body[numField] = isNaN(parsed) ? 0 : Math.max(0, parsed);
    }
  }

  // Validate boolean fields
  if (req.body.isPartial !== undefined) {
    req.body.isPartial = Boolean(req.body.isPartial);
  }

  // Validate markers array
  if (req.body.markers !== undefined) {
    if (!Array.isArray(req.body.markers)) {
      req.body.markers = [];
    } else {
      // Sanitize each marker
      req.body.markers = req.body.markers.slice(0, 50).map(m => ({
        type   : typeof m.type    === "string" ? m.type.slice(0, 20)    : "error",
        line   : typeof m.line    === "number" ? m.line                 : 1,
        col    : typeof m.col     === "number" ? m.col                  : 0,
        message: typeof m.message === "string" ? m.message.slice(0, 200): "",
        source : typeof m.source  === "string" ? m.source.slice(0, 20)  : "unknown",
      }));
    }
  }

  next();
}

module.exports = { validateCodePayload };
