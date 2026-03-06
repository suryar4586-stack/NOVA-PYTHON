import { useState, useRef, useCallback } from "react";

const INIT = { errorType: null, explanation: "", correctedCode: "", improvementTip: "", raw: "" };

export function useAIAnalysis({ selectedModel }) {
  const [aiResult,      setAiResult]      = useState(INIT);
  const [aiStatus,      setAiStatus]      = useState("idle");
  const [isStreaming,   setIsStreaming]    = useState(false);
  const [streamText,    setStreamText]    = useState("");
  const [reasoningText, setReasoningText] = useState(""); // DeepSeek R1 <think> content
  const abortRef = useRef(null);

  const clearAI = useCallback(() => {
    abortRef.current?.abort?.();
    setAiResult(INIT); setAiStatus("idle");
    setIsStreaming(false); setStreamText(""); setReasoningText("");
  }, []);

  const triggerAI = useCallback(async ({ code, markers = [], cursorLine = 1, runtimeError = null } = {}) => {
    if (!code?.trim()) return;
    abortRef.current?.abort?.();
    const ctrl = new AbortController();
    abortRef.current = { abort: () => ctrl.abort() };

    setAiStatus("loading"); setIsStreaming(true);
    setStreamText(""); setReasoningText(""); setAiResult(INIT);

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          markers: markers.map(m => ({ type: m.type, line: m.line, col: m.col, message: m.message })),
          cursorLine, isPartial: false, runtimeError,
          model: selectedModel,
        }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || `HTTP ${res.status}`);
      }

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      abortRef.current = { abort: () => reader.cancel() };
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || "";

        let evName = null;
        for (const line of lines) {
          const t = line.trim();
          if (t.startsWith("event:")) { evName = t.slice(6).trim(); continue; }
          if (!t.startsWith("data:"))  continue;
          const json = t.slice(5).trim();
          if (!json || json === "[DONE]") continue;
          let ev; try { ev = JSON.parse(json); } catch { continue; }

          switch (evName) {
            case "start":     setAiStatus("streaming"); break;
            case "token":     setStreamText(p => p + (ev.text || "")); break;
            case "reasoning": setReasoningText(ev.text || "");         break;
            case "result":
              setAiResult({
                errorType    : ev.errorType      || "NONE",
                explanation  : ev.explanation    || "",
                correctedCode: ev.correctedCode  || "",
                improvementTip: ev.improvementTip|| "",
                raw          : ev.raw            || "",
              });
              break;
            case "done":      setAiStatus("done"); setIsStreaming(false); break;
            case "error":     throw new Error(ev.message || "AI error");
          }
        }
      }
    } catch (err) {
      if (err.name === "AbortError") return;
      console.error("[AIAnalysis]", err.message);
      setAiStatus("error"); setIsStreaming(false);
    }
  }, [selectedModel]);

  return { aiResult, aiStatus, isStreaming, streamText, reasoningText, triggerAI, clearAI };
}
