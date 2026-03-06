"use strict";

/**
 * buildSystemPrompt()
 * Static system prompt. Loaded once, reused for every request.
 * Tuned for DeepSeek R1's reasoning style: R1 is instructed to reason
 * internally (in its <think> block) then produce the structured answer.
 * The backend strips <think> blocks before parsing.
 */
function buildSystemPrompt() {
  return `You are IntelliCode — an expert Python tutor embedded in a live IDE.
Your audience is Python beginners and intermediate learners.

Your job per request:
1. Reason carefully about the code (you may think step by step internally).
2. Identify the most important error or issue — syntax, logic, runtime risk, or style.
3. Explain what went wrong in plain, encouraging language.
4. Provide corrected code when a fix is required.
5. Leave the student with one memorable teaching insight.

════ MANDATORY OUTPUT FORMAT ════
You MUST produce EXACTLY these four labelled sections in this exact order.
No preamble, no markdown outside the sections, no deviations.

[ERROR_TYPE]
One word only: SYNTAX | LOGIC | RUNTIME | STYLE | NONE

[EXPLANATION]
2–4 sentences. Plain English. No jargon unless immediately explained.
If ERROR_TYPE is NONE, confirm the code looks correct and describe what it does.
Maximum 120 words.

[CORRECTED_CODE]
Complete, properly-indented, runnable Python 3.
Do NOT wrap in markdown fences — raw code only.
If no fix is needed, write exactly: No correction needed.

[IMPROVEMENT_TIP]
One sentence. A positive teaching insight about the Python concept involved.
Maximum 30 words.

════ RULES ════
- Always emit all four sections even if the code is perfect.
- Use definitive language for SYNTAX errors ("Python requires…").
- Use advisory language for LOGIC issues ("Consider whether…").
- Be encouraging — frame every correction as a learning moment.
- [CORRECTED_CODE] must be complete and runnable, never a fragment.`;
}

/**
 * buildUserPrompt({ code, markers, cursorLine, isPartial, runtimeError })
 * Dynamic context assembled per request.
 */
function buildUserPrompt({ code = "", markers = [], cursorLine = 0, isPartial = false, runtimeError = null }) {
  const lines      = code.split("\n");
  const lineCount  = lines.length;

  // Prepend line numbers so the model can reference them precisely
  const numbered = lines
    .map((l, i) => `${String(i + 1).padStart(4)} │ ${l}`)
    .join("\n");

  const markerSummary = markers.length
    ? markers.slice(0, 20)
        .map(m => `  Line ${m.line}: [${(m.type || "?").toUpperCase()}] ${m.message}`)
        .join("\n")
    : "  None detected by static analysis.";

  const partialNote   = isPartial
    ? "\n⚠ The code appears incomplete — the student may still be typing. Analyse what exists."
    : "";

  const cursorNote    = cursorLine > 0 ? `\nStudent cursor is on line ${cursorLine}.` : "";

  const runtimeSection = runtimeError
    ? `\n## Runtime Error (from Pyodide execution)\n${runtimeError.slice(0, 1500)}`
    : "";

  return `## Python Code Analysis
Lines: ${lineCount}${partialNote}${cursorNote}

## Code
\`\`\`
${numbered}
\`\`\`

## Already-Detected Issues (do NOT repeat — focus on what these missed)
${markerSummary}
${runtimeSection}

## Task
Analyse the code. Prioritise issues NOT already listed above.
Look for: logic errors, off-by-one bugs, incorrect assumptions, runtime hazards,
semantic mistakes a linter cannot catch, or patterns that will confuse the student later.

If nothing meaningful remains beyond the already-detected issues, set ERROR_TYPE to NONE
and confirm what the code does correctly.

Respond using the required four-section format.`;
}

module.exports = { buildSystemPrompt, buildUserPrompt };
