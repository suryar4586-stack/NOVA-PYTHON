import { memo } from "react";

export default memo(function StatusBar({
  errCount, warnCount, cursorLine, isAnalyzing, isStreaming,
}) {
  return (
    <div className="flex items-center justify-between px-4 py-1 text-xs font-code flex-shrink-0 select-none"
      style={{ background: errCount > 0 ? "#120a0a" : "var(--s2)", borderTop:"1px solid var(--sb)" }}>

      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5" style={{ color: errCount>0 ? "var(--crimson)" : "var(--ghost)" }}>
          ✕ {errCount} ERR
        </span>
        <span className="flex items-center gap-1.5" style={{ color: warnCount>0 ? "var(--amber)" : "var(--ghost)" }}>
          ▲ {warnCount} WARN
        </span>
        {isAnalyzing && <span style={{ color:"var(--ice)" }}>● VALIDATING</span>}
        {isStreaming  && <span style={{ color:"var(--teal)", animation:"pulse 1.5s infinite" }}>● R1 THINKING</span>}
      </div>

      <div className="flex items-center gap-5" style={{ color:"var(--ghost)" }}>
        <span>LN {cursorLine}</span>
        <span>PYTHON 3</span>
        <span>UTF-8</span>
        <span style={{ color:"var(--ice)" }}>
          ✦ OPENROUTER
        </span>
      </div>
    </div>
  );
});
