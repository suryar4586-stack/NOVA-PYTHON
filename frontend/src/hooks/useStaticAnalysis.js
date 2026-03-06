import { useState, useEffect, useRef } from "react";

function djb2(s) { let h=5381; for(let i=0;i<s.length;i++) h=((h<<5)+h)^s.charCodeAt(i); return h>>>0; }

export function useStaticAnalysis(code) {
  const [staticMarkers, setStaticMarkers] = useState([]);
  const [isAnalyzing,   setIsAnalyzing]   = useState(false);
  const abortRef = useRef(null);
  const hashRef  = useRef(null);

  useEffect(() => {
    if (!code?.trim()) { setStaticMarkers([]); return; }
    const hash = djb2(code);
    if (hash === hashRef.current) return;
    hashRef.current = hash;

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      setIsAnalyzing(true);
      try {
        const res = await fetch("/api/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code }),
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { markers = [] } = await res.json();

        setStaticMarkers(markers.map(m => ({
          severity:        m.type === "error" ? 8 : m.type === "warning" ? 4 : 2,
          startLineNumber: m.line    || 1,
          startColumn:     (m.col   || 0) + 1,
          endLineNumber:   m.endLine || m.line || 1,
          endColumn:       m.endCol  || 999,
          message:         m.message || "",
          source:          `IC (${m.source || "static"})`,
          type:  m.type,
          line:  m.line,
          col:   m.col || 0,
        })));
      } catch (err) {
        if (err.name !== "AbortError") {
          console.warn("[StaticAnalysis]", err.message);
          setStaticMarkers([]);
        }
      } finally { setIsAnalyzing(false); }
    })();

    return () => ctrl.abort();
  }, [code]);

  return { staticMarkers, isAnalyzing };
}
