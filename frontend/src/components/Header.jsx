import { memo } from "react";

const Spin = () => (
  <svg className="animate-spin" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
    <circle cx="12" cy="12" r="10" strokeOpacity=".2"/>
    <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
  </svg>
);

export default memo(function Header({
  onRun, onAIAnalyze, onOpenFile, onSaveFile, onClear, onModelClick,
  isRunning, isStreaming, errCount, selectedModel,
}) {
  const modelShort = (selectedModel || "").split("/").pop() || selectedModel;

  return (
    <header className="flex items-center gap-3 px-4 py-2 flex-shrink-0 select-none"
      style={{ background:"var(--s2)", borderBottom:"1px solid var(--sb)" }}>

      {/* Brand */}
      <div className="flex items-center gap-2 mr-1">
        <div className="font-display text-base tracking-tight"
          style={{ color:"var(--teal)", textShadow:"0 0 12px rgba(0,229,200,.35)" }}>
          NOVA
        </div>
        <div className="text-xs font-code"
          style={{ color:"var(--ghost)", letterSpacing:"1.5px" }}>
          /AI PYTHON
        </div>
      </div>

      <Sep />

      {/* Status pills */}
      <div className="flex items-center gap-2 flex-1 min-w-0">
        <StatusPill label="OPENROUTER" color="var(--ice)" />
        <button onClick={onModelClick}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs font-code transition-colors"
          style={{ background:"var(--s3)", border:"1px solid var(--sb)", color:"var(--muted)" }}
          onMouseEnter={e => { e.currentTarget.style.color="var(--text)"; e.currentTarget.style.borderColor="var(--s4)"; }}
          onMouseLeave={e => { e.currentTarget.style.color="var(--muted)"; e.currentTarget.style.borderColor="var(--sb)"; }}>
          ◈ {modelShort}
          <svg width="7" height="7" viewBox="0 0 10 7" fill="currentColor">
            <path d="M0 0l5 7 5-7z"/>
          </svg>
        </button>
        {errCount > 0 && (
          <div className="flex items-center gap-1 px-2 py-1 rounded text-xs font-code"
            style={{ background:"rgba(240,64,64,.12)", border:"1px solid rgba(240,64,64,.3)", color:"var(--crimson)" }}>
            ✕ {errCount} ERROR{errCount > 1 ? "S" : ""}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        <Btn onClick={onOpenFile}
          style={{ background:"var(--s3)", border:"1px solid var(--s4)", color:"var(--text)" }}
          hoverStyle={{ borderColor:"var(--ice)", boxShadow:"0 0 10px rgba(126,207,255,.12)" }}>
          FILE 
        </Btn>
        <Btn onClick={onSaveFile}
          style={{ background:"var(--s3)", border:"1px solid var(--s4)", color:"var(--text)" }}
          hoverStyle={{ borderColor:"var(--ice)", boxShadow:"0 0 10px rgba(126,207,255,.12)" }}>
          SAVE
        </Btn>
        <Btn onClick={onRun} disabled={isRunning}
          style={{ background:"var(--teal)", color:"#040810" }}
          hoverStyle={{ boxShadow:"0 0 14px rgba(0,229,200,.4)" }}>
          {isRunning ? <><Spin /> RUN…</> : <>▶ RUN</>}
        </Btn>
        <Btn onClick={onAIAnalyze} disabled={isStreaming}
          style={{ background:"var(--s3)", border:"1px solid var(--s4)", color:"var(--ice)" }}
          hoverStyle={{ borderColor:"var(--ice)", boxShadow:"0 0 10px rgba(126,207,255,.15)" }}>
          {isStreaming ? <><Spin /> ANALYSING…</> : <>✦ AI ANALYZE</>}
        </Btn>
        <Btn onClick={onClear}
          style={{ background:"var(--s3)", border:"1px solid var(--sb)", color:"var(--ghost)" }}
          hoverStyle={{ color:"var(--muted)" }}>
          ⌫
        </Btn>
      </div>
    </header>
  );
});

function Sep() {
  return <div className="w-px h-5 flex-shrink-0" style={{ background:"var(--faint)" }}/>;
}

function StatusPill({ active, activeColor, inactiveColor, label, color, dot }) {
  const c = active !== undefined
    ? (active ? activeColor : (inactiveColor || "var(--ghost)"))
    : (color || "var(--ghost)");
  return (
    <div className="flex items-center gap-1.5 px-2 py-1 rounded text-xs font-code flex-shrink-0"
      style={{ background:`${c}14`, border:`1px solid ${c}35`, color:c }}>
      {dot && <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
        style={{ background:"currentColor", animation: active ? "none" : "pulse 2s infinite" }}/>}
      {label}
    </div>
  );
}

function Btn({ onClick, disabled, style, hoverStyle, children }) {
  return (
    <button onClick={onClick} disabled={disabled}
      className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-code font-semibold tracking-wide transition-all flex-shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
      style={{ ...style }}
      onMouseEnter={e => { if (!disabled && hoverStyle) Object.assign(e.currentTarget.style, hoverStyle); }}
      onMouseLeave={e => { if (hoverStyle) Object.keys(hoverStyle).forEach(k => { e.currentTarget.style[k] = style[k] || ""; }); }}>
      {children}
    </button>
  );
}
