import { useState, useEffect, useRef, useCallback } from "react";

const EXECUTION_TIMEOUT_MS = 5000;
const MAX_OUTPUT_LINES = 1000;

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function formatElapsed(startedAt) {
  const elapsed = Math.max(0, nowMs() - startedAt);
  return `Execution time: ${elapsed.toFixed(1)} ms`;
}

export function usePyodide({ onRuntimeError, onSuccess } = {}) {
  const [pyodideReady, setPyodideReady] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [output, setOutput] = useState([]);
  const pyRef = useRef(null);
  const loadRef = useRef(null);
  const lineNum = useRef(0);

  const ensurePyodide = useCallback(async () => {
    if (pyRef.current) return pyRef.current;
    if (loadRef.current) return loadRef.current;

    setIsLoading(true);
    loadRef.current = (async () => {
      try {
        if (!window.loadPyodide) {
          await new Promise((ok, fail) => {
            const s = document.createElement("script");
            s.src = "https://cdn.jsdelivr.net/pyodide/v0.26.1/full/pyodide.js";
            s.onload = ok;
            s.onerror = () => fail(new Error("Failed to load Pyodide runtime from CDN. Check internet connection."));
            document.head.appendChild(s);
          });
        }
        const py = await window.loadPyodide({
          indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.1/full/",
        });
        pyRef.current = py;
        setPyodideReady(true);
        return py;
      } finally {
        setIsLoading(false);
      }
    })();
    return loadRef.current;
  }, []);

  useEffect(() => {
    ensurePyodide().catch((e) => {
      console.error("[Pyodide] load failed:", e);
      setOutput([{ id: 1, text: "Failed to initialize Python runtime. Check network and refresh.", type: "stderr" }]);
    });
  }, [ensurePyodide]);

  const clearOutput = useCallback(() => {
    setOutput([]);
    lineNum.current = 0;
  }, []);

  const push = useCallback((text, type) => {
    lineNum.current += 1;
    setOutput((p) => [...p, { id: lineNum.current, text, type }]);
  }, []);

  const withTimeout = useCallback((promise, ms) => (
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("__IC_TIMEOUT__")), ms);
      promise.then(
        (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        }
      );
    })
  ), []);

  const runCode = useCallback(
    async (code, stdinValue = "") => {
      if (!code?.trim()) {
        push("No code to run.", "info");
        return;
      }

      const startedAt = nowMs();
      const source = String(code || "");
      const obviousInfiniteLoop = /\bwhile\s+(?:True|1)\s*:/.test(source);
      if (obviousInfiniteLoop) {
        setIsRunning(true);
        setTimeout(() => {
          push("Infinite loop detected at execution timeout. Execution terminated.", "stderr");
          push(formatElapsed(startedAt), "info");
          onRuntimeError?.("Infinite loop detected at execution timeout. Execution terminated.");
          setIsRunning(false);
        }, EXECUTION_TIMEOUT_MS);
        return;
      }

      const stdinRaw = String(stdinValue ?? "");

      setIsRunning(true);
      try {
        if (!pyRef.current && !loadRef.current) {
          push("Loading Pyodide runtime...", "info");
        }

        const py = await ensurePyodide();
        let stdoutBuffer = "";
        let stderrBuffer = "";
        let wroteOutput = false;
        let outputLineCount = 0;

        const emitOutputLine = (line, type) => {
          if (outputLineCount >= MAX_OUTPUT_LINES) {
            throw new Error("__IC_OUTPUT_LIMIT__");
          }
          push(line, type);
          outputLineCount += 1;
          wroteOutput = true;
        };

        const flushBuffered = (type) => {
          if (type === "stdout") {
            if (stdoutBuffer) {
              emitOutputLine(stdoutBuffer, "stdout");
              stdoutBuffer = "";
            }
            return;
          }
          if (stderrBuffer) {
            emitOutputLine(stderrBuffer, "stderr");
            stderrBuffer = "";
          }
        };

        const pushChunkLines = (chunk, type) => {
          if (!chunk) return;
          if (type === "stdout") stdoutBuffer += chunk;
          else stderrBuffer += chunk;

          const current = type === "stdout" ? stdoutBuffer : stderrBuffer;
          const parts = current.split("\n");
          const complete = parts.slice(0, -1);
          const remainder = parts[parts.length - 1] ?? "";

          complete.forEach((line) => {
            emitOutputLine(line, type);
          });

          if (type === "stdout") stdoutBuffer = remainder;
          else stderrBuffer = remainder;
        };

        py.setStdout({ batched: (t) => pushChunkLines(t, "stdout") });
        py.setStderr({ batched: (t) => pushChunkLines(t, "stderr") });

        const stdinLines = stdinRaw
          .replace(/\r/g, "")
          .split("\n");
        const normalizedLines = (stdinLines.length === 1 && stdinLines[0] === "") ? [] : stdinLines;
        py.globals.set("__ic_stdin_json", JSON.stringify(normalizedLines));
        py.globals.set("__ic_emit_input_line", (line) => {
          emitOutputLine(String(line ?? ""), "stdout");
        });
        await py.runPythonAsync(`
import builtins
import collections
import json
import re

_ic_queue = collections.deque(json.loads(__ic_stdin_json))

def _ic_extract_value(prompt, raw):
    text = "" if raw is None else str(raw)
    p = "" if prompt is None else str(prompt).strip()
    def _norm_label(s):
        t = "" if s is None else str(s).lower()
        t = re.sub(r"\\{[^}]*\\}", "", t)
        t = re.sub(r"\\d+", "", t)
        t = re.sub(r"[^a-z]+", " ", t).strip()
        return t
    if not p:
        return text
    if text.startswith(p):
        return text[len(p):].lstrip()
    if ":" in text:
        left, right = text.split(":", 1)
        left = left.strip().lower()
        p_low = p.rstrip(":").strip().lower()
        if p_low and (p_low == left or p_low in left):
            return right.lstrip()
        left_norm = _norm_label(left)
        p_norm = _norm_label(p_low)
        if p_norm and left_norm and p_norm == left_norm:
            return right.lstrip()
    return text

def __ic_input(prompt=""):
    if not _ic_queue:
        raise EOFError("Error: Not enough input values provided.")
    raw_line = _ic_queue.popleft()
    value = _ic_extract_value(prompt, raw_line)
    __ic_emit_input_line(f"{prompt}{value}")
    return value

builtins.input = __ic_input
        `);

        await withTimeout(py.runPythonAsync(code), EXECUTION_TIMEOUT_MS);

        flushBuffered("stdout");
        flushBuffered("stderr");

        if (!wroteOutput) push("(no output)", "info");
        onSuccess?.();
      } catch (err) {
        const rawMsg = (err?.message || String(err));
        if (rawMsg.includes("__IC_OUTPUT_LIMIT__")) {
          push("Output limit exceeded. Program stopped.", "stderr");
          onRuntimeError?.("Output limit exceeded. Program stopped.");
          return;
        }
        if (rawMsg.includes("__IC_TIMEOUT__")) {
          const maybeInfinite = /\bwhile\s+(?:True|1)\s*:/.test(String(code || ""));
          if (maybeInfinite) {
            push("Infinite loop detected at execution timeout. Execution terminated.", "stderr");
            onRuntimeError?.("Infinite loop detected at execution timeout. Execution terminated.");
            return;
          }
          push("Execution stopped due to timeout", "stderr");
          push(
            "Program stopped: execution time exceeded. Possible infinite loop detected.",
            "stderr"
          );
          onRuntimeError?.("Execution stopped due to timeout.");
          return;
        }
        if (rawMsg.includes("Error: Not enough input values provided.")) {
          push("Error: Not enough input values provided.", "stderr");
          onRuntimeError?.(err.toString());
          return;
        }
        const msg = rawMsg
          .split("\n")
          .filter((l) => !l.includes("pyodide.asm") && l.trim())
          .join("\n");
        const safeMsg = msg || "Execution failed. Please check code and runtime setup.";
        safeMsg.split("\n").filter(Boolean).forEach((l) => push(l, "stderr"));
        onRuntimeError?.(safeMsg);
      } finally {
        push(formatElapsed(startedAt), "info");
        setIsRunning(false);
      }
    },
    [ensurePyodide, onRuntimeError, onSuccess, push, withTimeout]
  );

  return {
    output,
    isRunning,
    pyodideReady,
    runCode,
    clearOutput,
  };
}
