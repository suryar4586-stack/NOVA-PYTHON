import { memo, useState } from "react";

const TYPE = {
  SYNTAX : { label:"SYNTAX ERROR",  color:"var(--crimson)", bg:"rgba(240,64,64,.06)",   border:"rgba(240,64,64,.2)"   },
  LOGIC  : { label:"LOGIC ERROR",   color:"var(--amber)",   bg:"rgba(245,166,35,.06)",  border:"rgba(245,166,35,.2)"  },
  RUNTIME: { label:"RUNTIME ERROR", color:"#f97316",        bg:"rgba(249,115,22,.06)",  border:"rgba(249,115,22,.2)"  },
  STYLE  : { label:"STYLE ISSUE",   color:"var(--ice)",     bg:"rgba(126,207,255,.06)", border:"rgba(126,207,255,.2)" },
  NONE   : { label:"NO ERRORS",     color:"var(--teal)",    bg:"rgba(0,229,200,.06)",   border:"rgba(0,229,200,.2)"   },
};

function Section({ label, color, bg, border, children }) {
  return (
    <div className="ai-section animate-slide-up" style={{ borderColor:border, background:"var(--s2)" }}>
      <div className="ai-section-head" style={{ background:bg, color, borderColor:border }}>{label}</div>
      <div className="ai-section-body">{children}</div>
    </div>
  );
}

function Chip({ onClick, color, children }) {
  return (
    <button onClick={onClick}
      className="text-xs font-code px-2 py-1 rounded transition-colors"
      style={{ background:`${color}14`, border:`1px solid ${color}35`, color }}
      onMouseEnter={e => { e.currentTarget.style.background=`${color}25`; }}
      onMouseLeave={e => { e.currentTarget.style.background=`${color}14`; }}>
      {children}
    </button>
  );
}

function CodeBlock({ code, onApply }) {
  const [copied, setCopied] = useState(false);
  const isNoop = !code || code === "No correction needed.";

  const doCopy = async () => {
    await navigator.clipboard.writeText(code).catch(()=>{});
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  if (isNoop) return (
    <p className="text-xs font-code italic" style={{ color:"var(--ghost)" }}>✓ No correction needed.</p>
  );

  return (
    <div>
      <div className="flex items-center justify-between px-3 py-1.5 mb-px"
        style={{ background:"#050810", borderRadius:"6px 6px 0 0", border:"1px solid var(--faint)", borderBottom:"none" }}>
        <span className="text-xs font-code" style={{ color:"var(--ghost)" }}>python</span>
        <div className="flex gap-1.5">
          <Chip onClick={() => onApply?.(code)} color="var(--teal)">⎘ APPLY FIX</Chip>
          <Chip onClick={doCopy} color="var(--muted)">{copied ? "✓ COPIED" : "COPY"}</Chip>
        </div>
      </div>
      <pre className="ai-code" style={{ borderRadius:"0 0 6px 6px" }}>{code}</pre>
    </div>
  );
}

function FormatText({ text = "" }) {
  // Render backtick spans as code chips
  return text.split(/(`[^`]+`)/g).map((p, i) =>
    p.startsWith("`") && p.endsWith("`")
      ? <code key={i} className="code-chip">{p.slice(1,-1)}</code>
      : <span key={i}>{p}</span>
  );
}

function ReasoningBlock({ text }) {
  const [open, setOpen] = useState(false);
  if (!text) return null;
  return (
    <div className="mb-2 px-3 py-2 rounded" style={{ background:"var(--s1)", border:"1px solid var(--faint)" }}>
      <button className="think-toggle" onClick={() => setOpen(p => !p)}>
        <span>{open ? "▾" : "▸"}</span>
        <span>R1 REASONING {open ? "HIDE" : "SHOW"}</span>
        <span className="ml-auto text-xs">{text.length} chars</span>
      </button>
      {open && <div className="think-body">{text}</div>}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-2 p-1">
      {[80,55,90,40,65].map((w,i) => (
        <div key={i} className="h-2.5 rounded animate-pulse"
          style={{ width:`${w}%`, background:"var(--s3)", animationDelay:`${i*.08}s`}}/>
      ))}
    </div>
  );
}

export default memo(function AIPanel({ aiResult, aiStatus, isStreaming, streamText, reasoningText, onApplyFix }) {
  const cfg     = TYPE[aiResult?.errorType] || TYPE.NONE;
  const hasDone = aiStatus === "done" && aiResult?.errorType;

  return (
    <div className="flex flex-col h-full overflow-hidden" style={{ background:"var(--s0)" }}>
      <div className="flex-1 overflow-y-auto p-4 space-y-3">

        {/* ── Idle ── */}
        {aiStatus === "idle" && (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center py-10">
            <div className="w-12 h-12 rounded-xl flex items-center justify-center text-xl font-display"
              style={{ background:"rgba(0,229,200,.06)", border:"1px solid rgba(0,229,200,.15)", color:"var(--teal)" }}>
              ✦
            </div>
            <div>
              <div className="font-ui font-semibold mb-1.5 text-sm" style={{ color:"var(--text)" }}>
                DeepSeek R1 Ready
              </div>
              <div className="text-xs font-code leading-relaxed max-w-56 mx-auto" style={{ color:"var(--muted)" }}>
                Press <span className="kbd">Ctrl+Shift+A</span> or click{" "}
                <span style={{ color:"var(--ice)" }}>✦ AI ANALYZE</span>
                {" "}for deep reasoning analysis.
              </div>
            </div>
            <div className="text-xs font-code px-3 py-1.5 rounded"
              style={{ background:"rgba(0,229,200,.06)", border:"1px solid rgba(0,229,200,.15)", color:"var(--teal)" }}>
              OPENROUTER · DEEPSEEK R1 0528
            </div>
          </div>
        )}

        {/* ── Loading ── */}
        {aiStatus === "loading" && (
          <div className="p-3">
            <div className="flex items-center gap-2 mb-4 text-xs font-code" style={{ color:"var(--ice)" }}>
              <svg className="animate-spin" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" strokeOpacity=".2"/>
                <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
              </svg>
              CONNECTING TO OPENROUTER…
            </div>
            <Skeleton/>
          </div>
        )}

        {/* ── Streaming (before structured result arrives) ── */}
        {isStreaming && streamText && !hasDone && (
          <>
            <ReasoningBlock text={reasoningText}/>
            <div className="rounded-lg p-4"
              style={{ background:"var(--s2)", border:"1px solid rgba(0,229,200,.15)" }}>
              <div className="flex items-center gap-2 mb-3 text-xs font-code" style={{ color:"var(--teal)" }}>
                <span className="w-2 h-2 rounded-full animate-pulse" style={{ background:"currentColor" }}/>
                ANALYSING…
              </div>
              <pre className="text-xs font-code leading-relaxed whitespace-pre-wrap typewriter"
                style={{ color:"var(--ghost)", maxHeight:"180px", overflow:"auto" }}>
                {streamText}
              </pre>
            </div>
          </>
        )}

        {/* ── Structured result ── */}
        {hasDone && !isStreaming && (
          <>
            <ReasoningBlock text={reasoningText}/>

            {/* Error Type */}
            <Section label="ERROR TYPE" color={cfg.color} bg={cfg.bg} border={cfg.border}>
              <span className="inline-flex items-center gap-2 px-3 py-1.5 rounded text-xs font-code font-bold"
                style={{ background:cfg.bg, border:`1px solid ${cfg.border}`, color:cfg.color }}>
                {cfg.label}
              </span>
            </Section>

            {/* Explanation */}
            <Section label="EXPLANATION" color="var(--ice)" bg="rgba(126,207,255,.05)" border="rgba(126,207,255,.15)">
              <p className="text-sm leading-relaxed font-ui" style={{ color:"var(--text)" }}>
                <FormatText text={aiResult.explanation || "—"}/>
              </p>
            </Section>

            {/* Corrected Code */}
            <Section label="CORRECTED CODE" color="var(--teal)" bg="rgba(0,229,200,.05)" border="rgba(0,229,200,.15)">
              <CodeBlock code={aiResult.correctedCode} onApply={onApplyFix}/>
            </Section>

            {/* Improvement Tip */}
            <Section label="IMPROVEMENT TIP" color="var(--amber)" bg="rgba(245,166,35,.05)" border="rgba(245,166,35,.15)">
              <p className="text-sm leading-relaxed font-ui" style={{ color:"var(--text)" }}>
                <FormatText text={aiResult.improvementTip || "—"}/>
              </p>
            </Section>

            <div className="flex justify-center pt-1 pb-2">
              <span className="text-xs font-code" style={{ color:"var(--faint)" }}>
                INTELLICODE · DEEPSEEK R1 · OPENROUTER
              </span>
            </div>
          </>
        )}

        {/* ── Error ── */}
        {aiStatus === "error" && (
          <div className="rounded-lg p-4 text-sm"
            style={{ background:"rgba(240,64,64,.06)", border:"1px solid rgba(240,64,64,.2)" }}>
            <div className="font-semibold mb-1.5 text-xs font-code" style={{ color:"var(--crimson)" }}>
              ✕ AI REQUEST FAILED
            </div>
            <p className="text-xs font-code leading-relaxed" style={{ color:"#f08080" }}>
              Check that <code>OPENROUTER_API_KEY</code> is set in <code>backend/.env</code> and your account has credits.
            </p>
            <a href="https://openrouter.ai/keys" target="_blank" rel="noopener noreferrer"
              className="text-xs font-code mt-2 inline-block" style={{ color:"var(--ice)" }}>
              openrouter.ai/keys →
            </a>
          </div>
        )}
      </div>
    </div>
  );
});
