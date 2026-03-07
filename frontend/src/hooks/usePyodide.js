import { useState, useEffect, useRef, useCallback } from "react";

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
            s.onerror = fail;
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

  const runCode = useCallback(
    async (code, stdinValue = "") => {
      if (!code?.trim()) {
        push("No code to run.", "info");
        return;
      }

      const stdinRaw = String(stdinValue ?? "");

      setIsRunning(true);
      const t0 = performance.now();
      try {
        if (!pyRef.current && !loadRef.current) {
          push("Loading Pyodide runtime...", "info");
        }

        const py = await ensurePyodide();
        let stdoutBuffer = "";
        let stderrBuffer = "";
        let wroteOutput = false;

        const flushBuffered = (type) => {
          if (type === "stdout") {
            if (stdoutBuffer) {
              push(stdoutBuffer, "stdout");
              stdoutBuffer = "";
              wroteOutput = true;
            }
            return;
          }
          if (stderrBuffer) {
            push(stderrBuffer, "stderr");
            stderrBuffer = "";
            wroteOutput = true;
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
            push(line, type);
            wroteOutput = true;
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
          push(String(line ?? ""), "stdout");
        });
        await py.runPythonAsync(`
import builtins
import collections
import json

_ic_queue = collections.deque(json.loads(__ic_stdin_json))

def _ic_extract_value(prompt, raw):
    text = "" if raw is None else str(raw)
    p = "" if prompt is None else str(prompt).strip()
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

        await py.runPythonAsync(code);

        flushBuffered("stdout");
        flushBuffered("stderr");

        if (!wroteOutput) push("(no output)", "info");
        onSuccess?.();
      } catch (e) {
        const ms = (performance.now() - t0).toFixed(1);
        const rawMsg = (e?.message || String(e));
        if (rawMsg.includes("Error: Not enough input values provided.")) {
          push("Error: Not enough input values provided.", "stderr");
          push(`Failed in ${ms} ms`, "stderr");
          onRuntimeError?.(e.toString());
          return;
        }
        const msg = rawMsg
          .split("\n")
          .filter((l) => !l.includes("pyodide.asm") && l.trim())
          .join("\n");
        msg.split("\n").filter(Boolean).forEach((l) => push(l, "stderr"));
        push(`Failed in ${ms} ms`, "stderr");
        onRuntimeError?.(e.toString());
      } finally {
        setIsRunning(false);
      }
    },
    [ensurePyodide, onRuntimeError, onSuccess, push]
  );

  return {
    output,
    isRunning: isRunning || isLoading,
    pyodideReady,
    runCode,
    clearOutput,
  };
}
