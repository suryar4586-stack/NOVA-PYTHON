import { useMemo } from "react";

const PY_KEYWORDS = new Set([
  "False", "None", "True", "and", "as", "assert", "async", "await", "break",
  "class", "continue", "def", "del", "elif", "else", "except", "finally",
  "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
  "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
  "match", "case",
]);

const PY_BUILTINS = new Set([
  "abs", "all", "any", "bool", "dict", "enumerate", "filter", "float", "input",
  "int", "len", "list", "map", "max", "min", "open", "pow", "print", "range",
  "reversed", "set", "sorted", "str", "sum", "tuple", "type", "zip",
]);

const KNOWN_WORDS = [...PY_KEYWORDS, ...PY_BUILTINS];
const BLOCK_STARTERS = /^(if|elif|else|for|while|def|class|try|except|finally|with|match|case)\b/;

function scanLineStructure(line = "") {
  let depth = 0;
  let hasTopLevelColon = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if ((ch === ")" || ch === "]" || ch === "}") && depth > 0) depth -= 1;
    else if (ch === ":" && depth === 0) hasTopLevelColon = true;
  }
  return { hasTopLevelColon, endsWithOpenGroup: depth > 0 };
}

function isOneEditAway(a, b) {
  if (a === b) return false;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (b.length > a.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  if (i < a.length || j < b.length) edits += 1;
  return edits === 1;
}

function closestKnownWord(token) {
  const t = token.toLowerCase();
  for (const word of KNOWN_WORDS) {
    const w = word.toLowerCase();
    if (w[0] !== t[0]) continue;
    if (isOneEditAway(t, w)) return word;
  }
  return null;
}

function parseDeclaredNames(lines) {
  const names = new Set();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const defMatch = line.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/);
    if (defMatch) {
      names.add(defMatch[1]);
      const params = defMatch[2].split(",").map((p) => p.trim().split("=")[0].trim()).filter(Boolean);
      params.forEach((p) => names.add(p.replace(/^\*+/, "")));
    }

    const classMatch = line.match(/^class\s+([A-Za-z_]\w*)/);
    if (classMatch) names.add(classMatch[1]);

    const assignMatch = line.match(/^([A-Za-z_]\w*)\s*=/);
    if (assignMatch) names.add(assignMatch[1]);

    const forMatch = line.match(/^for\s+([A-Za-z_]\w*)\s+in\b/);
    if (forMatch) names.add(forMatch[1]);

    const importMatch = line.match(/^import\s+(.+)/);
    if (importMatch) {
      importMatch[1].split(",").forEach((part) => {
        const n = part.trim().split(/\s+as\s+/i).pop();
        if (n) names.add(n);
      });
    }

    const fromImportMatch = line.match(/^from\s+[A-Za-z0-9_.]+\s+import\s+(.+)/);
    if (fromImportMatch) {
      fromImportMatch[1].split(",").forEach((part) => {
        const n = part.trim().split(/\s+as\s+/i).pop();
        if (n && n !== "*") names.add(n);
      });
    }
  }
  return names;
}

function stripStringsAndComments(code) {
  const out = Array.from(code);
  let i = 0;
  let mode = null; // { quote: "'"|'"', triple: boolean }

  while (i < code.length) {
    const ch = code[i];

    if (!mode) {
      if (ch === "#") {
        out[i] = " ";
        i += 1;
        while (i < code.length && code[i] !== "\n") {
          out[i] = " ";
          i += 1;
        }
        continue;
      }

      if (ch === "'" || ch === "\"") {
        // Mask optional string prefix immediately before the quote (r, f, b, u, rf, fr, etc.)
        let j = i - 1;
        while (j >= 0 && /[A-Za-z]/.test(code[j])) j -= 1;
        const prefix = code.slice(j + 1, i);
        if (
          prefix &&
          prefix.length <= 2 &&
          /^[rRuUbBfF]+$/.test(prefix) &&
          (j < 0 || /[\s([{:;,=+\-*/%<>!&|^~]/.test(code[j]))
        ) {
          for (let k = j + 1; k < i; k += 1) out[k] = " ";
        }

        const triple = code.slice(i, i + 3) === ch.repeat(3);
        mode = { quote: ch, triple };
        if (triple) {
          out[i] = " ";
          if (i + 1 < out.length) out[i + 1] = " ";
          if (i + 2 < out.length) out[i + 2] = " ";
          i += 3;
        } else {
          out[i] = " ";
          i += 1;
        }
        continue;
      }

      i += 1;
      continue;
    }

    if (ch === "\n") {
      i += 1;
      continue;
    }

    if (mode.triple) {
      if (code.slice(i, i + 3) === mode.quote.repeat(3)) {
        out[i] = " ";
        if (i + 1 < out.length) out[i + 1] = " ";
        if (i + 2 < out.length) out[i + 2] = " ";
        i += 3;
        mode = null;
      } else {
        out[i] = " ";
        i += 1;
      }
      continue;
    }

    if (ch === "\\") {
      out[i] = " ";
      if (i + 1 < out.length && code[i + 1] !== "\n") {
        out[i + 1] = " ";
        i += 2;
      } else {
        i += 1;
      }
      continue;
    }

    if (ch === mode.quote) {
      out[i] = " ";
      i += 1;
      mode = null;
      continue;
    }

    out[i] = " ";
    i += 1;
  }

  return out.join("");
}

export function useLiveValidation(code) {
  return useMemo(() => {
    const markers = [];
    if (!code) return { liveMarkers: markers, liveErrorCount: 0, lineErrors: [] };

    const lines = code.split("\n");
    const sanitizedCode = stripStringsAndComments(code);
    const sanitizedLines = sanitizedCode.split("\n");
    const declaredNames = parseDeclaredNames(lines);
    const bracketStack = [];
    const openingToClosing = { "(": ")", "[": "]", "{": "}" };
    const closingToOpening = { ")": "(", "]": "[", "}": "{" };

    const pushError = (lineNumber, startCol, endCol, message) => {
      markers.push({
        severity: 8,
        startLineNumber: lineNumber,
        startColumn: startCol,
        endLineNumber: lineNumber,
        endColumn: endCol,
        message,
        source: "IC (live)",
        type: "error",
        line: lineNumber,
        col: startCol - 1,
      });
    };

    sanitizedLines.forEach((line, index) => {
      const lineNumber = index + 1;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;

      for (let col = 0; col < line.length; col += 1) {
        const ch = line[col];
        if (openingToClosing[ch]) bracketStack.push({ ch, lineNumber, col });
        if (closingToOpening[ch]) {
          const top = bracketStack[bracketStack.length - 1];
          if (!top || top.ch !== closingToOpening[ch]) {
            pushError(lineNumber, col + 1, col + 2, "Missing closing bracket");
          } else {
            bracketStack.pop();
          }
        }
      }

      const { hasTopLevelColon, endsWithOpenGroup } = scanLineStructure(line);
      const explicitContinuation = /\\\s*$/.test(line);
      if (BLOCK_STARTERS.test(trimmed) && !hasTopLevelColon && !endsWithOpenGroup && !explicitContinuation) {
        pushError(lineNumber, 1, line.length + 1, "Missing ':' at end of block statement");
      }

      const tokenRegex = /[A-Za-z_]\w*/g;
      let match;
      while ((match = tokenRegex.exec(line)) !== null) {
        const token = match[0];
        const startCol = match.index + 1;
        const endCol = startCol + token.length;
        if (PY_KEYWORDS.has(token) || PY_BUILTINS.has(token) || declaredNames.has(token)) continue;
        if (/^[A-Z_][A-Z0-9_]*$/.test(token)) continue;

        const suggested = closestKnownWord(token);
        if (suggested) {
          pushError(lineNumber, startCol, endCol, `Unknown token: ${token} (did you mean '${suggested}'?)`);
        }
      }
    });

    bracketStack.forEach((entry) => {
      pushError(
        entry.lineNumber,
        entry.col + 1,
        entry.col + 2,
        `Missing closing bracket '${openingToClosing[entry.ch]}'`
      );
    });

    const lineErrors = [];
    const seenLines = new Set();
    markers
      .slice()
      .sort((a, b) => (a.line - b.line) || (a.col - b.col))
      .forEach((m) => {
      if (seenLines.has(m.line)) return;
      seenLines.add(m.line);
      lineErrors.push({ line: m.line, message: m.message });
      });

    return {
      liveMarkers: markers,
      liveErrorCount: markers.length,
      lineErrors,
    };
  }, [code]);
}
