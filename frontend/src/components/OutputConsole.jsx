import { useEffect, useRef, memo } from "react";

export default memo(function OutputConsole({ output = [], isRunning }) {
  const bottomRef = useRef(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [output]);

  const typeColor = {
    stdout: "var(--text)",
    stderr: "var(--crimson)",
    info:   "var(--ice)",
    success:"var(--teal)",
  };

  return (
    <div className="flex flex-col h-full" style={{ background:"#080b0f" }}>
      {/* Terminal chrome */}
      <div className="flex items-center gap-2 px-4 py-1.5 flex-shrink-0"
        style={{ background:"var(--s1)", borderBottom:"1px solid var(--sb)" }}>
        <div className="flex gap-1.5">
          {["#f04040","#f5a623","#00e5c8"].map(c => (
            <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background:c, opacity:.7 }}/>
          ))}
        </div>
        <span className="text-xs font-code ml-2" style={{ color:"var(--ghost)" }}>
          python3 · pyodide wasm
        </span>
        {isRunning && (
          <span className="ml-auto flex items-center gap-1.5 text-xs font-code" style={{ color:"var(--amber)" }}>
            <svg className="animate-spin" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" strokeOpacity=".2"/>
              <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
            </svg>
            RUNNING
          </span>
        )}
      </div>

      {/* Lines */}
      <div className="flex-1 overflow-y-auto p-4 space-y-px">
        {output.length === 0 && !isRunning && (
          <div className="text-xs font-code" style={{ color:"var(--faint)" }}>
            <span style={{ color:"var(--ghost)" }}>$</span> press ▶ RUN or Ctrl+Enter
          </div>
        )}
        {output.map(line => (
          <div key={line.id} className="tline">
            <span className="tline-num">{line.id}</span>
            <span style={{ color: typeColor[line.type] || typeColor.stdout }}>
              {line.type === "stderr" && !line.text.startsWith("✗") ? "✕ " : ""}{line.text}
            </span>
          </div>
        ))}
        {isRunning && (
          <div className="tline mt-1">
            <span className="tline-num">→</span>
            <span style={{ color:"var(--amber)" }}>executing<span className="typewriter"/></span>
          </div>
        )}
        <div ref={bottomRef}/>
      </div>
    </div>
  );
});
