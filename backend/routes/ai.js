"use strict";
const express  = require("express");
const fetch    = require("node-fetch");
const { aiLimiter }        = require("../middleware/rateLimiter");
const { validateCodeBody } = require("../middleware/bodyValidator");
const { sanitizeForPrompt } = require("../middleware/bodyValidator");
const { buildSystemPrompt, buildUserPrompt } = require("../services/promptBuilder");
const router = express.Router();

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";

// ── Allowed models ─────────────────────────────────────────
const MODELS = [
  { id: "deepseek/deepseek-r1-0528",           label: "DeepSeek R1 0528",    provider: "DeepSeek",  speed: "medium", cost: "$$",  reasoning: true,  badge: "default" },
  { id: "deepseek/deepseek-r1",                label: "DeepSeek R1",         provider: "DeepSeek",  speed: "slow",   cost: "$$$", reasoning: true  },
  { id: "deepseek/deepseek-chat-v3-0324",      label: "DeepSeek V3 0324",    provider: "DeepSeek",  speed: "fast",   cost: "$"                     },
  { id: "openai/gpt-4o-mini",                  label: "GPT-4o Mini",         provider: "OpenAI",    speed: "fast",   cost: "$"                     },
  { id: "openai/gpt-4o",                       label: "GPT-4o",              provider: "OpenAI",    speed: "medium", cost: "$$$"                   },
  { id: "anthropic/claude-3-haiku",            label: "Claude 3 Haiku",      provider: "Anthropic", speed: "fast",   cost: "$"                     },
  { id: "anthropic/claude-3.5-sonnet",         label: "Claude 3.5 Sonnet",   provider: "Anthropic", speed: "medium", cost: "$$"                    },
  { id: "google/gemini-flash-1.5",             label: "Gemini Flash 1.5",    provider: "Google",    speed: "fast",   cost: "$"                     },
  { id: "mistralai/mistral-7b-instruct",       label: "Mistral 7B",          provider: "Mistral",   speed: "fast",   cost: "$"                     },
];
const ALLOWED_IDS = new Set(MODELS.map(m => m.id));

// GET /api/ai/models
router.get("/models", (_req, res) => res.json({
  models: MODELS,
  defaultModel: process.env.OPENROUTER_DEFAULT_MODEL || "deepseek/deepseek-r1-0528",
}));

// POST /api/ai/analyze
router.post("/analyze", aiLimiter, validateCodeBody, async (req, res) => {
  const {
    code,
    markers     = [],
    cursorLine  = 0,
    isPartial   = false,
    runtimeError= null,
    model       = process.env.OPENROUTER_DEFAULT_MODEL || "deepseek/deepseek-r1-0528",
  } = req.body;

  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey || apiKey === "your_openrouter_api_key_here") {
    return res.status(503).json({
      error: "OPENROUTER_API_KEY not configured. Set it in backend/.env",
    });
  }

  const selectedModel = ALLOWED_IDS.has(model)
    ? model
    : (process.env.OPENROUTER_DEFAULT_MODEL || "deepseek/deepseek-r1-0528");

  // Is this a reasoning model that emits <think> blocks?
  const isReasoning = MODELS.find(m => m.id === selectedModel)?.reasoning ?? false;

  // ── SSE response headers ──────────────────────────────
  res.setHeader("Content-Type",       "text/event-stream");
  res.setHeader("Cache-Control",      "no-cache, no-transform");
  res.setHeader("Connection",         "keep-alive");
  res.setHeader("X-Accel-Buffering",  "no");
  res.flushHeaders();

  const send = (event, data) => {
    try { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { /* client gone */ }
  };

  send("start", { model: selectedModel, isReasoning, timestamp: Date.now() });

  const systemPrompt = buildSystemPrompt();
  const userPrompt   = buildUserPrompt({
    code        : sanitizeForPrompt(code),
    markers,
    cursorLine,
    isPartial,
    runtimeError: runtimeError ? sanitizeForPrompt(runtimeError) : null,
  });

  let openRouterRes;
  try {
    openRouterRes = await fetch(OPENROUTER_URL, {
      method : "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type" : "application/json",
        "HTTP-Referer" : process.env.OPENROUTER_SITE_URL  || "http://localhost:5173",
        "X-Title"      : process.env.OPENROUTER_SITE_NAME || "IntelliCode",
      },
      body: JSON.stringify({
        model      : selectedModel,
        stream     : true,
        temperature: isReasoning ? 0.6 : 0.2,  // R1 recommended temp is higher
        max_tokens : 4000,                       // R1 needs room for think block + answer
        messages   : [
          { role: "system", content: systemPrompt },
          { role: "user",   content: userPrompt   },
        ],
      }),
      timeout: 90_000, // R1 reasoning can take time
    });

    if (!openRouterRes.ok) {
      let msg = `OpenRouter ${openRouterRes.status}`;
      try { const j = await openRouterRes.json(); msg = j?.error?.message || msg; } catch {}
      send("error", { message: msg, code: openRouterRes.status, retryable: openRouterRes.status >= 500 || openRouterRes.status === 429 });
      return res.end();
    }
  } catch (fetchErr) {
    send("error", { message: `Cannot reach OpenRouter: ${fetchErr.message}`, retryable: true });
    return res.end();
  }

  // ── Stream tokens ─────────────────────────────────────
  const { TextDecoder } = require("util");
  const decoder  = new TextDecoder("utf-8");
  let lineBuf    = "";
  let fullText   = "";
  let thinkBuf   = "";  // accumulates <think> content
  let inThink    = false;
  let answerText = "";  // text after </think>

  req.on("close", () => { try { openRouterRes.body.destroy(); } catch {} });

  try {
    for await (const chunk of openRouterRes.body) {
      lineBuf += decoder.decode(chunk, { stream: true });
      const lines = lineBuf.split("\n");
      lineBuf = lines.pop() || "";

      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith("data:")) continue;
        const json = t.slice(5).trim();
        if (!json || json === "[DONE]") continue;

        let ev;
        try { ev = JSON.parse(json); } catch { continue; }

        const delta  = ev?.choices?.[0]?.delta?.content || "";
        const finish = ev?.choices?.[0]?.finish_reason;

        if (delta) {
          fullText += delta;

          if (isReasoning) {
            // ── Handle <think>…</think> blocks ───────────
            let remaining = fullText;

            if (!inThink && !answerText) {
              // Haven't started yet — look for <think>
              const tStart = remaining.indexOf("<think>");
              if (tStart !== -1) {
                inThink = true;
                remaining = remaining.slice(tStart + 7);
              }
            }

            if (inThink) {
              const tEnd = remaining.indexOf("</think>");
              if (tEnd !== -1) {
                // Think block complete
                thinkBuf   = remaining.slice(0, tEnd);
                inThink    = false;
                answerText = remaining.slice(tEnd + 8).trimStart();
                // Emit reasoning summary event (frontend can show it collapsed)
                send("reasoning", { text: thinkBuf });
                if (answerText) send("token", { text: answerText });
              } else {
                thinkBuf = remaining;
                // Don't forward think tokens to the answer stream
              }
            } else {
              // We're past </think> — normal answer tokens
              const newAnswer = fullText.includes("</think>")
                ? fullText.slice(fullText.indexOf("</think>") + 8).trimStart()
                : delta;
              answerText = newAnswer;
              send("token", { text: delta });
            }
          } else {
            // Non-reasoning model — forward all tokens
            send("token", { text: delta });
          }
        }

        if (finish) {
          // Extract clean answer (after </think> if present)
          const cleanText = isReasoning
            ? (fullText.includes("</think>")
                ? fullText.slice(fullText.indexOf("</think>") + 8).trimStart()
                : fullText)
            : fullText;

          const structured = parseStructuredResponse(cleanText);
          send("result", structured);
          send("done",   { model: selectedModel, totalChars: cleanText.length, timestamp: Date.now() });
        }
      }
    }

    // Fallback: stream ended without finish_reason
    if (fullText && !res.writableEnded) {
      const cleanText = isReasoning && fullText.includes("</think>")
        ? fullText.slice(fullText.indexOf("</think>") + 8).trimStart()
        : fullText;
      send("result", parseStructuredResponse(cleanText));
      send("done",   { model: selectedModel, timestamp: Date.now() });
    }
  } catch (streamErr) {
    if (!res.writableEnded)
      send("error", { message: `Stream error: ${streamErr.message}`, retryable: true });
  } finally {
    if (!res.writableEnded) res.end();
  }
});

// ── Parse the four-section structured response ────────────
function parseStructuredResponse(text) {
  const extract = (tag) => {
    const re = new RegExp(`\\[${tag}\\]\\s*([\\s\\S]*?)(?=\\[[A-Z_]+\\]|$)`, "i");
    const m  = text.match(re);
    return m ? m[1].trim() : "";
  };

  const rawType = extract("ERROR_TYPE").toUpperCase();
  let errorType = "NONE";
  if      (rawType.includes("SYNTAX"))  errorType = "SYNTAX";
  else if (rawType.includes("LOGIC"))   errorType = "LOGIC";
  else if (rawType.includes("RUNTIME")) errorType = "RUNTIME";
  else if (rawType.includes("STYLE"))   errorType = "STYLE";
  else if (rawType.includes("NONE"))    errorType = "NONE";

  const rawCode = extract("CORRECTED_CODE");
  const correctedCode = rawCode
    .replace(/^```(?:python)?\n?/im, "")
    .replace(/\n?```$/m, "")
    .trim();

  return {
    errorType,
    explanation    : extract("EXPLANATION"),
    correctedCode,
    improvementTip : extract("IMPROVEMENT_TIP"),
    raw            : text,
  };
}

module.exports = router;
