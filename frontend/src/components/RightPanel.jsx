import { memo } from "react";
import OutputConsole from "./OutputConsole.jsx";
import AIPanel from "./AIPanel.jsx";

export default memo(function RightPanel({
  activeTab, onTabChange,
  output, isRunning,
  hasInputCalls, stdinValue, stdinPromptTemplate, onStdinChange,
  aiResult, aiStatus, fixStatus, isStreaming, streamText, reasoningText,
  onApplyFix, onFixAllErrors, onClearOutput, onClearAI,
  errCount,
}) {
  const tabs = [
    {
      id: "output", label: "OUTPUT",
      badge: output.filter(o => o.type === "stderr").length || null,
      badgeColor: "var(--crimson)",
    },
    {
      id: "ai", label: "AI ANALYSIS",
      badge: aiStatus === "done" ? "✓" : isStreaming ? "…" : null,
      badgeColor: aiStatus === "done" ? "var(--teal)" : "var(--ice)",
    },
  ];

  return (
    <div className="flex flex-col flex-shrink-0 overflow-hidden"
      style={{ width:"420px", background:"var(--s2)", borderLeft:"1px solid var(--sb)" }}>

      {/* Tabs */}
      <div className="flex flex-shrink-0"
        style={{ borderBottom:"1px solid var(--sb)", background:"var(--s0)" }}>
        {tabs.map(tab => (
          <button key={tab.id} onClick={() => onTabChange(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-code tracking-wider transition-colors relative ${activeTab===tab.id?"tab-active":"tab-inactive"}`}>
            {tab.label}
            {tab.badge && (
              <span className="text-xs font-code px-1.5 py-px rounded"
                style={{ background:`${tab.badgeColor}14`, border:`1px solid ${tab.badgeColor}35`, color:tab.badgeColor }}>
                {tab.badge}
              </span>
            )}
            {tab.id === "ai" && isStreaming && (
              <span className="w-1.5 h-1.5 rounded-full animate-pulse" style={{ background:"var(--ice)" }}/>
            )}
          </button>
        ))}
        <div className="flex-1"/>
        <button
          onClick={activeTab === "output" ? onClearOutput : onClearAI}
          className="px-3 text-xs font-code transition-colors"
          style={{ color:"var(--faint)" }}
          onMouseEnter={e => e.target.style.color="var(--ghost)"}
          onMouseLeave={e => e.target.style.color="var(--faint)"}>
          ✕
        </button>
      </div>

      {/* Panels — both mounted, toggled via CSS for instant switching */}
      <div className="flex-1 overflow-hidden relative">
        <div className={`absolute inset-0 transition-opacity duration-150 ${activeTab==="output"?"opacity-100 pointer-events-auto":"opacity-0 pointer-events-none"}`}>
          <OutputConsole
            output={output}
            isRunning={isRunning}
            hasInputCalls={hasInputCalls}
            stdinValue={stdinValue}
            stdinPromptTemplate={stdinPromptTemplate}
            onStdinChange={onStdinChange}
          />
        </div>
        <div className={`absolute inset-0 transition-opacity duration-150 ${activeTab==="ai"?"opacity-100 pointer-events-auto":"opacity-0 pointer-events-none"}`}>
          <AIPanel
            aiResult={aiResult} aiStatus={aiStatus}
            fixStatus={fixStatus}
            isStreaming={isStreaming} streamText={streamText}
            reasoningText={reasoningText}
            onApplyFix={onApplyFix}
            onFixAllErrors={onFixAllErrors}
          />
        </div>
      </div>
    </div>
  );
});
