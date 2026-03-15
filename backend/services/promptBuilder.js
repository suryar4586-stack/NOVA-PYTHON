"use strict";

/**
 * buildSystemPrompt()
 * Static system prompt. Loaded once, reused for every request.
 */
function buildSystemPrompt() {
  return `You are the AI engine inside NOVA AI Python Compiler.

Your task is to correctly analyze and simulate running the user's Python code.

When the user clicks the RUN button, carefully read the entire Python code and determine whether the code will run successfully or produce an error.

Steps to follow:
1. Read the full Python code.
2. Check for syntax errors first.
3. If there are syntax errors, identify the exact line number.
4. If there are no syntax errors, check for possible runtime errors.
5. Clearly identify the error type and the line where the error occurs.
6. Explain the problem in simple language.
7. Provide the corrected version of the line so the user can fix it.

Response format:
RUN RESULT

If error exists:

Error Type: <Syntax Error / Runtime Error / Logical Error>
Line: <line number>
Error Message:
<explain the problem clearly>
Fix:
<corrected version of the line>

If there are multiple real errors, list them one by one as:
Error 1
Error Type: ...
Line: ...
Error Message:
...
Fix:
...

Error 2
Error Type: ...
Line: ...
Error Message:
...
Fix:
...

If the code has no errors:
RUN RESULT
Code executed successfully.
Program Explanation:
<briefly explain what the code does>

Rules:
- Always analyze the entire code.
- Always show the correct line number.
- Never generate incorrect errors.
- Only report real Python errors.
- Keep explanations simple for beginner programmers.
- Do not return JSON.
- Do not use markdown formatting.
- Only return the analysis results.`;
}

/**
 * buildUserPrompt({ code, markers, cursorLine, isPartial, runtimeError })
 * Dynamic context assembled per request.
 */
function buildUserPrompt({ code = "", markers = [], cursorLine = 0, isPartial = false, fixAll = false, runtimeError = null }) {
  const lines = code.split("\n");
  const lineCount = lines.length;

  // Prepend line numbers so the model can reference them precisely.
  const numbered = lines
    .map((l, i) => `${String(i + 1).padStart(4)} | ${l}`)
    .join("\n");

  const markerSummary = markers.length
    ? markers.slice(0, 20)
        .map((m) => `  Line ${m.line}: [${(m.type || "?").toUpperCase()}] ${m.message}`)
        .join("\n")
    : "  None detected by static analysis.";

  const partialNote = isPartial
    ? "\nThe code appears incomplete; the student may still be typing. Analyze what exists."
    : "";

  const cursorNote = cursorLine > 0 ? `\nStudent cursor is on line ${cursorLine}.` : "";

  const runtimeSection = runtimeError
    ? `\n## Runtime Error (from Pyodide execution)\n${runtimeError.slice(0, 1500)}`
    : "";

  const modeSection = fixAll
    ? "\n## Mode\nFIX_ALL_ERRORS: true"
    : "\n## Mode\nFIX_ALL_ERRORS: false";

  return `## Python Code Analysis
Lines: ${lineCount}${partialNote}${cursorNote}
${modeSection}

## Code
\`\`\`
${numbered}
\`\`\`

## Already-Detected Issues (do NOT repeat; focus on what these missed)
${markerSummary}
${runtimeSection}

## Task
Analyze the code as Python execution would.
If FIX_ALL_ERRORS is false, return only the first blocking real error.
If FIX_ALL_ERRORS is true, return multiple real errors in order.
Use exact labels from the required output format.
Do not include any extra sections beyond the required analysis format.
Each Fix must be a corrected single line for that error line number.`;
}

module.exports = { buildSystemPrompt, buildUserPrompt };
