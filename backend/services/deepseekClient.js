// services/deepseekClient.js
// ─────────────────────────────────────────────────────────────
//  Thin wrapper around the DeepSeek Chat Completions API.
//  Supports both streaming (SSE) and non-streaming calls.
//
//  DeepSeek API is OpenAI-compatible:
//  Base URL: https://api.deepseek.com/v1
//  Docs:     https://platform.deepseek.com/docs
// ─────────────────────────────────────────────────────────────

const fetch = require("node-fetch");

const DEEPSEEK_BASE    = "https://api.deepseek.com/v1";
const DEEPSEEK_MODEL   = "deepseek-chat";
const DEFAULT_TIMEOUT  = 30_000; // 30s

/**
 * SYSTEM PROMPT — establishes DeepSeek's role as a Python tutor.
 * Keep this stable; per-request context goes in the user message.
 */
const SYSTEM_PROMPT = `You are an expert Python tutor and code intelligence engine integrated into a live coding IDE.

Your role is to:
1. Detect syntax errors, logic errors, runtime errors, and style issues in Python code.
2. Explain errors in clear, beginner-friendly language — as if teaching a student, not writing docs.
3. Provide corrected code when an error exists.
4. Add a short educational insight that teaches the underlying concept.

ALWAYS respond using EXACTLY this structure (tags are mandatory):

[ERROR_TYPE]
One of: SYNTAX | LOGIC | RUNTIME | STYLE | NONE

[EXPLANATION]
2-4 sentences explaining what is wrong and why, in plain English. If NONE, confirm the code looks correct and describe what it does.

[CORRECTED_CODE]
The corrected Python code snippet. If no correction needed, write exactly: No correction needed.

[TEACHING_NOTE]
One concise sentence teaching the underlying Python concept related to this error or the code pattern.

Rules:
- Never use markdown headers or bullet points outside the tagged sections.
- Code in [CORRECTED_CODE] must be valid, properly indented Python.
- Keep [TEACHING_NOTE] to one sentence only.
- For NONE errors, still provide [CORRECTED_CODE] as "No correction needed."
- Be encouraging, not condescending.`;

/**
 * streamDeepSeek(userPrompt, onToken)
 * Calls DeepSeek with streaming=true.
 * Calls onToken(string) for each text delta received.
 * Returns the full concatenated response.
 */
async function streamDeepSeek(userPrompt, onToken) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey || apiKey === "your_deepseek_api_key_here") {
    throw new Error("DEEPSEEK_API_KEY is not configured. Please set it in backend/.env");
  }

  const response = await fetch(`${DEEPSEEK_BASE}/chat/completions`, {
    method : "POST",
    headers: {
      "Content-Type" : "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model      : DEEPSEEK_MODEL,
      stream     : true,
      max_tokens : 1024,
      temperature: 0.2,  // low temp for deterministic, accurate analysis
      messages   : [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: userPrompt    },
      ],
    }),
    timeout: DEFAULT_TIMEOUT,
  });

  if (!response.ok) {
    const errText = await response.text();
    let errMsg = `DeepSeek API error: ${response.status}`;
    try {
      const parsed = JSON.parse(errText);
      errMsg = parsed?.error?.message || errMsg;
    } catch { /* ignore */ }
    throw new Error(errMsg);
  }

  // Parse the SSE stream from DeepSeek
  let fullText = "";
  const decoder = new (require("util").TextDecoder)();

  for await (const chunk of response.body) {
    const text  = decoder.decode(chunk, { stream: true });
    const lines = text.split("\n").filter(l => l.trim().startsWith("data:"));

    for (const line of lines) {
      const data = line.slice(5).trim(); // remove "data: " prefix
      if (data === "[DONE]") continue;

      try {
        const parsed = JSON.parse(data);
        const delta  = parsed?.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          onToken(delta);
        }
      } catch { /* skip malformed SSE lines */ }
    }
  }

  return fullText;
}

/**
 * callDeepSeek(userPrompt, maxTokens)
 * Non-streaming call. Returns full response string.
 * Used for completion suggestions where streaming isn't needed.
 */
async function callDeepSeek(userPrompt, maxTokens = 512) {
  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey || apiKey === "your_deepseek_api_key_here") {
    throw new Error("DEEPSEEK_API_KEY is not configured.");
  }

  const response = await fetch(`${DEEPSEEK_BASE}/chat/completions`, {
    method : "POST",
    headers: {
      "Content-Type" : "application/json",
      "Authorization": `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model      : DEEPSEEK_MODEL,
      stream     : false,
      max_tokens : maxTokens,
      temperature: 0.3,
      messages   : [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user",   content: userPrompt    },
      ],
    }),
    timeout: DEFAULT_TIMEOUT,
  });

  if (!response.ok) {
    throw new Error(`DeepSeek API error: ${response.status}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content || "";
}

module.exports = { streamDeepSeek, callDeepSeek };
