import { useState, useEffect, useRef, useCallback } from "react";

export function usePyodide({ onRuntimeError, onSuccess } = {}) {
  const [pyodideReady, setPyodideReady] = useState(false);
  const [isRunning,    setIsRunning]    = useState(false);
  const [output,       setOutput]       = useState([]);
  const pyRef   = useRef(null);
  const lineNum = useRef(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!window.loadPyodide) {
          await new Promise((ok, fail) => {
            const s = document.createElement("script");
            s.src = "https://cdn.jsdelivr.net/pyodide/v0.26.1/full/pyodide.js";
            s.onload = ok; s.onerror = fail;
            document.head.appendChild(s);
          });
        }
        const py = await window.loadPyodide({
          indexURL: "https://cdn.jsdelivr.net/pyodide/v0.26.1/full/",
        });
        if (!cancelled) { pyRef.current = py; setPyodideReady(true); }
      } catch (e) { console.error("[Pyodide] load failed:", e); }
    })();
    return () => { cancelled = true; };
  }, []);

  const clearOutput = useCallback(() => { setOutput([]); lineNum.current = 0; }, []);

  const push = useCallback((text, type) => {
    lineNum.current += 1;
    setOutput(p => [...p, { id: lineNum.current, text, type }]);
  }, []);

  const runCode = useCallback(async (code) => {
    if (!pyRef.current) { push("Pyodide is still loading…", "info"); return; }
    if (!code?.trim())  { push("No code to run.", "info");            return; }
    setIsRunning(true);
    const t0 = performance.now();
    try {
      const py = pyRef.current;
      let out = "", err = "";
      py.setStdout({ batched: t => { out += t; } });
      py.setStderr({ batched: t => { err += t; } });
      await py.runPythonAsync(code);
      const ms = (performance.now() - t0).toFixed(1);
      if (out) out.split("\n").filter(Boolean).forEach(l => push(l, "stdout"));
      if (err) err.split("\n").filter(Boolean).forEach(l => push(l, "stderr"));
      if (!out && !err) push("(no output)", "info");
      push(`✓ finished in ${ms} ms`, "success");
      onSuccess?.();
    } catch (e) {
      const ms  = (performance.now() - t0).toFixed(1);
      const msg = (e?.message || String(e))
        .split("\n").filter(l => !l.includes("pyodide.asm") && l.trim()).join("\n");
      msg.split("\n").filter(Boolean).forEach(l => push(l, "stderr"));
      push(`✗ failed in ${ms} ms`, "stderr");
      onRuntimeError?.(e.toString());
    } finally { setIsRunning(false); }
  }, [push, onSuccess, onRuntimeError]);

  return { output, isRunning, pyodideReady, runCode, clearOutput };
}
