import { useEffect, useRef, memo } from "react";

export default memo(function OutputConsole({
  output = [],
  isRunning,
  hasInputCalls = false,
  stdinValue = "",
  stdinPromptTemplate = "",
  onStdinChange,
}) {
  const bottomRef = useRef(null);
  const stdinRef = useRef(null);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [output]);

  const promptLines = stdinPromptTemplate ? stdinPromptTemplate.split("\n") : [];

  const handleStdinKeyDown = (e) => {
    if (e.key !== "Enter" || e.shiftKey || !promptLines.length) return;
    const ta = stdinRef.current;
    if (!ta) return;
    e.preventDefault();

    const pos = ta.selectionStart || 0;
    const value = ta.value || "";
    const before = value.slice(0, pos);
    const currentLine = before.split("\n").length - 1;
    const nextLine = Math.min(currentLine + 1, promptLines.length - 1);

    const lines = value.split("\n");
    while (lines.length < promptLines.length) lines.push(promptLines[lines.length] || "");
    const normalized = lines.join("\n");
    if (normalized !== value) onStdinChange?.(normalized);

    let lineStart = 0;
    for (let i = 0; i < nextLine; i += 1) lineStart += (lines[i]?.length || 0) + 1;
    const target = lineStart + (promptLines[nextLine]?.length || 0);

    requestAnimationFrame(() => {
      const targetEl = stdinRef.current;
      if (!targetEl) return;
      targetEl.focus();
      targetEl.setSelectionRange(target, target);
    });
  };

  const typeColor = {
    stdout: "var(--text)",
    stderr: "var(--crimson)",
    info: "var(--ice)",
    success: "var(--teal)",
  };

  return (
    <div className="flex flex-col h-full" style={{ background: "#080b0f" }}>
      <div className="flex items-center gap-2 px-4 py-1.5 flex-shrink-0"
        style={{ background: "var(--s1)", borderBottom: "1px solid var(--sb)" }}>
        <div className="flex gap-1.5">
          {["#f04040", "#f5a623", "#00e5c8"].map((c) => (
            <span key={c} className="w-2.5 h-2.5 rounded-full" style={{ background: c, opacity: 0.7 }} />
          ))}
        </div>
        <span className="text-xs font-code ml-2" style={{ color: "var(--ghost)" }}>
          python3 · pyodide wasm
        </span>
        {isRunning && (
          <span className="ml-auto flex items-center gap-1.5 text-xs font-code" style={{ color: "var(--amber)" }}>
            <svg className="animate-spin" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <circle cx="12" cy="12" r="10" strokeOpacity=".2" />
              <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round" />
            </svg>
            RUNNING
          </span>
        )}
      </div>

      {hasInputCalls && (
        <div className="px-4 py-2 flex-shrink-0" style={{ borderBottom: "1px solid var(--sb)", background: "#0a1017" }}>
          <label className="text-xs font-code block mb-1" style={{ color: "var(--ghost)" }}>
            Input (STDIN)
          </label>
          <textarea
            ref={stdinRef}
            value={stdinValue}
            onChange={(e) => onStdinChange?.(e.target.value)}
            onKeyDown={handleStdinKeyDown}
            placeholder={"5\n7\nhello"}
            rows={4}
            className="w-full px-2 py-1.5 text-xs font-code rounded outline-none resize-y"
            style={{ background: "var(--s1)", border: "1px solid var(--sb)", color: "var(--text)", maxHeight: "120px", overflowY: "auto" }}
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 space-y-px">
        {output.length === 0 && !isRunning && (
          <div className="text-xs font-code" style={{ color: "var(--faint)" }}>
            <span style={{ color: "var(--ghost)" }}>$</span> press RUN or Ctrl+Enter
          </div>
        )}
        {output.map((line) => (
          <div
            key={line.id}
            className="text-xs font-code leading-7 whitespace-pre-wrap"
            style={{ color: typeColor[line.type] || typeColor.stdout }}
          >
            {line.text}
          </div>
        ))}
        {isRunning && (
          <div className="text-xs font-code leading-7" style={{ color: "var(--amber)" }}>
            executing<span className="typewriter" />
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
});
