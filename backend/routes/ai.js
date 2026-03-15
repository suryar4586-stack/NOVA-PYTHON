"use strict";
const express  = require("express");
const fetch    = require("node-fetch");
const { aiLimiter }        = require("../middleware/rateLimiter");
const { validateCodeBody } = require("../middleware/bodyValidator");
const { sanitizeForPrompt } = require("../middleware/bodyValidator");
const { buildSystemPrompt, buildUserPrompt } = require("../services/promptBuilder");
const router = express.Router();

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const TRACEBACK_LINE_RE = /\bline\s+(\d+)\b/i;
const PY_ERROR_RE = /\b([A-Za-z_]\w*Error)\s*:\s*([^\n]+)/;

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
    fixAll      = false,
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
    fixAll: Boolean(fixAll),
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
        temperature: 0.1,
        top_p      : 0.2,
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

          const structured = parseStructuredResponse(cleanText, code);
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
      send("result", parseStructuredResponse(cleanText, code));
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
function parseStructuredResponse(text, sourceCode = "") {
  const extract = (tag) => {
    const re = new RegExp(`\\[${tag}\\]\\s*([\\s\\S]*?)(?=\\[[A-Z_]+\\]|$)`, "i");
    const m  = text.match(re);
    return m ? m[1].trim() : "";
  };
  const extractLabel = (label) => {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const labels = ["Error Type", "Line", "Line Number", "Error Message", "Explanation", "Simple Explanation", "Suggested Fix", "Fixed Code", "Improvement Tip", "Program Explanation"];
    const other = labels
      .filter((l) => l !== label)
      .map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const re = new RegExp(
      `(?:^|\\n)\\s*${escaped}\\s*(?:\\([^)]*\\))?\\s*[:\\-]\\s*([\\s\\S]*?)(?=\\n\\s*(?:${other.join("|")})\\s*(?:\\([^)]*\\))?\\s*[:\\-]|$)`,
      "i"
    );
    const m = text.match(re);
    return m ? m[1].trim() : "";
  };

  const parseFixes = (raw) => {
    if (!raw) return [];
    const cleaned = raw
      .replace(/^```(?:json)?\n?/i, "")
      .replace(/\n?```$/m, "")
      .trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (!Array.isArray(parsed)) return [];
      const asLine = (value) => {
        if (Number.isInteger(value)) return value;
        if (typeof value !== "string") return null;
        const n = Number.parseInt(value, 10);
        return Number.isInteger(n) ? n : null;
      };
      return parsed
        .map((f) => ({
          startLine: asLine(f?.startLine ?? f?.start_line ?? f?.line),
          endLine  : asLine(f?.endLine ?? f?.end_line ?? f?.line),
          oldCode  : typeof f?.oldCode === "string" ? f.oldCode
            : typeof f?.old_code === "string" ? f.old_code
            : "",
          newCode  : typeof f?.newCode === "string" ? f.newCode
            : typeof f?.new_code === "string" ? f.new_code
            : "",
        }))
        .filter((f) => Number.isInteger(f.startLine) && Number.isInteger(f.endLine) && f.startLine > 0 && f.endLine >= f.startLine);
    } catch {
      return [];
    }
  };

  const parseAnalysisBlocks = (rawText, codeText) => {
    const lines = String(codeText || "").replace(/\r/g, "").split("\n");
    const blockRe = /Error\s+\d+\s*\n\s*Line:\s*(\d+)\s*\n\s*Error Type:\s*([^\n]+)\s*\n[\s\S]*?Problem:\s*([\s\S]*?)\n\s*Fix:\s*([\s\S]*?)(?=\n\s*---\s*(?:\n|$)|\n\s*Error\s+\d+\s*\n|$)/gi;
    const parsed = [];
    let m;
    while ((m = blockRe.exec(rawText)) !== null) {
      const line = Number.parseInt(m[1], 10);
      if (!Number.isInteger(line) || line <= 0 || line > lines.length) continue;
      const type = String(m[2] || "").trim();
      const problem = String(m[3] || "").trim();
      const fixLine = String(m[4] || "").replace(/\r/g, "").trim();
      if (!fixLine) continue;
      parsed.push({
        line,
        type,
        problem,
        fixLine,
      });
    }
    const lineFixes = parsed.map((item) => ({
      startLine: item.line,
      endLine: item.line,
      oldCode: lines[item.line - 1] ?? "",
      newCode: item.fixLine,
    }));
    return { parsed, lineFixes };
  };

  const parseRunResultBlocks = (rawText, codeText) => {
    const lines = String(codeText || "").replace(/\r/g, "").split("\n");
    const blockRe = /(?:^|\n)\s*(?:Error\s+\d+\s*\n)?\s*Error Type:\s*([^\n]+)\s*\n\s*Line:\s*(\d+)\s*\n\s*Error Message:\s*([\s\S]*?)\n\s*Fix:\s*([\s\S]*?)(?=\n\s*(?:Error\s+\d+\s*\n)?\s*Error Type:|\n\s*Program Explanation:|\n\s*Code executed successfully\.?|\s*$)/gi;
    const parsed = [];
    let m;
    while ((m = blockRe.exec(rawText)) !== null) {
      const type = String(m[1] || "").trim();
      const line = Number.parseInt(m[2], 10);
      if (!Number.isInteger(line) || line <= 0 || line > lines.length) continue;
      const message = String(m[3] || "").trim();
      const fixLine = String(m[4] || "").replace(/\r/g, "").trim();
      if (!fixLine) continue;
      parsed.push({ type, line, message, fixLine });
    }
    const lineFixes = parsed.map((item) => ({
      startLine: item.line,
      endLine: item.line,
      oldCode: lines[item.line - 1] ?? "",
      newCode: item.fixLine,
    }));
    return { parsed, lineFixes };
  };

  const applyFixesToCode = (codeText, fixes = []) => {
    const lines = String(codeText || "").replace(/\r/g, "").split("\n");
    const sorted = [...fixes].sort((a, b) => b.startLine - a.startLine);
    sorted.forEach((f) => {
      const idx = f.startLine - 1;
      if (idx < 0 || idx >= lines.length) return;
      lines.splice(idx, 1, String(f.newCode ?? ""));
    });
    return lines.join("\n");
  };

  const tracebackLine = (() => {
    const m = text.match(TRACEBACK_LINE_RE);
    return m ? Number.parseInt(m[1], 10) : null;
  })();
  const tracebackErr = (() => {
    const m = text.match(PY_ERROR_RE);
    return m ? { type: m[1], message: m[2].trim() } : null;
  })();

  const rawType = (extract("ERROR_TYPE") || extractLabel("Error Type") || (tracebackErr?.type ?? "")).toUpperCase();
  let errorType = "NONE";
  if      (rawType.includes("SYNTAX"))  errorType = "SYNTAX";
  else if (rawType.includes("LOGIC"))   errorType = "LOGIC";
  else if (rawType.includes("RUNTIME")) errorType = "RUNTIME";
  else if (rawType.includes("STYLE"))   errorType = "STYLE";
  else if (rawType.includes("NAME"))    errorType = "RUNTIME";
  else if (rawType.includes("TYPE"))    errorType = "RUNTIME";
  else if (rawType.includes("VALUE"))   errorType = "RUNTIME";
  else if (rawType.includes("INDEX"))   errorType = "RUNTIME";
  else if (rawType.includes("KEY"))     errorType = "RUNTIME";
  else if (rawType.includes("NONE"))    errorType = "NONE";

  const lineFixes = parseFixes(extract("TARGETED_FIXES"));
  const analysisParsed = lineFixes.length === 0 ? parseAnalysisBlocks(text, sourceCode) : { parsed: [], lineFixes: [] };
  const runParsed = (lineFixes.length === 0 && analysisParsed.lineFixes.length === 0)
    ? parseRunResultBlocks(text, sourceCode)
    : { parsed: [], lineFixes: [] };
  const finalLineFixes = lineFixes.length > 0
    ? lineFixes
    : (analysisParsed.lineFixes.length > 0 ? analysisParsed.lineFixes : runParsed.lineFixes);

  // Backward-compat fallback for older model outputs.
  const rawCode = extract("CORRECTED_CODE") || extractLabel("Fixed Code");
  let correctedCode = rawCode
    .replace(/^```(?:python)?\n?/im, "")
    .replace(/\n?```$/m, "")
    .trim();
  const labeledLine = Number.parseInt(extractLabel("Line Number") || extractLabel("Line"), 10);
  const lineNumber = Number.isInteger(labeledLine) ? labeledLine : tracebackLine;
  const errorMessage = extractLabel("Error Message") || (tracebackErr?.message ?? "");
  const labeledExplanation = extractLabel("Explanation") || extractLabel("Simple Explanation");
  const labeledFix = extractLabel("Suggested Fix");
  const runProgramExplanation = extractLabel("Program Explanation");
  const runSuccess = /Code executed successfully\.?/i.test(text);
  const finalExplanation = extract("EXPLANATION")
    || [
      runSuccess ? "Code executed successfully." : "",
      Number.isInteger(lineNumber) ? `Line ${lineNumber}.` : "",
      errorMessage ? `Error: ${errorMessage}` : "",
      labeledExplanation,
      analysisParsed.parsed.length > 0 ? analysisParsed.parsed.map((item) => `Line ${item.line}: ${item.problem}`).join(" ") : "",
      runParsed.parsed.length > 0 ? runParsed.parsed.map((item) => `Line ${item.line}: ${item.message}`).join(" ") : "",
      runProgramExplanation || "",
    ].filter(Boolean).join(" ");
  const fallbackTip = (() => {
    if (analysisParsed.parsed.length > 0) {
      return "After fixing errors, run the program again and test different inputs to confirm each branch behaves as expected.";
    }
    if (finalLineFixes.length > 0) {
      return "Use small functions and clear variable names so future bugs are easier to find and fix.";
    }
    return "Keep code readable with consistent naming and add a quick test case after each change.";
  })();
  const finalTip = extract("IMPROVEMENT_TIP") || extractLabel("Improvement Tip") || labeledFix || fallbackTip;
  if (!correctedCode && finalLineFixes.length > 0 && sourceCode) {
    correctedCode = applyFixesToCode(sourceCode, finalLineFixes);
  }

  return {
    errorType,
    explanation    : finalExplanation,
    lineFixes: finalLineFixes,
    correctedCode,
    improvementTip : finalTip,
    raw            : text,
  };
}

module.exports = router;
