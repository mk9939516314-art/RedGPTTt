import { useState, useRef, useEffect } from "react";
import { Sparkles, Sun, Moon, ChevronDown, Check, Settings, Download, FileText, FileType } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import { useModel, MODELS, type ModelId } from "@/hooks/useModel";
import { useMode, MODES, type ModeId } from "@/hooks/useMode";
import { cn } from "@/lib/utils";

interface ChatHeaderProps {
  conversationId: number | null;
  conversationTitle?: string;
  onOpenSettings: () => void;
}

export default function ChatHeader({ conversationId, conversationTitle, onOpenSettings }: ChatHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const { model, setModel, currentModel } = useModel();
  const { mode, setMode, currentMode } = useMode();
  const [modelOpen, setModelOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const modelRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (modelRef.current && !modelRef.current.contains(e.target as Node)) setModelOpen(false);
      if (modeRef.current && !modeRef.current.contains(e.target as Node)) setModeOpen(false);
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const ModeIcon = currentMode.icon;

  const downloadText = async (id: number, title: string) => {
    try {
      const res = await fetch(`/api/openai/conversations/${id}/export`);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${title?.replace(/[^a-z0-9]/gi, "_") || "chat"}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
    }
  };

  const downloadPdf = async (id: number, title: string) => {
    try {
      const res = await fetch(`/api/openai/conversations/${id}/export`);
      if (!res.ok) throw new Error("Export failed");
      const text = await res.text();

      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margin = 48;
      const maxW = pageW - margin * 2;
      let y = margin;

      const lines = text.split("\n");
      for (const raw of lines) {
        let line = raw;
        let fontStyle: "normal" | "bold" = "normal";
        let size = 11;
        if (line.startsWith("# ")) { fontStyle = "bold"; size = 18; line = line.slice(2); }
        else if (line.startsWith("## ")) { fontStyle = "bold"; size = 13; line = line.slice(3); }
        doc.setFont("helvetica", fontStyle);
        doc.setFontSize(size);
        const wrapped = doc.splitTextToSize(line || " ", maxW);
        for (const w of wrapped) {
          if (y > pageH - margin) {
            doc.addPage();
            y = margin;
          }
          doc.text(w, margin, y);
          y += size * 1.35;
        }
      }
      doc.save(`${title?.replace(/[^a-z0-9]/gi, "_") || "chat"}.pdf`);
    } catch (err) {
      console.error("PDF export error:", err);
    }
  };

  return (
    <div className="hidden md:flex items-center justify-between gap-3 px-6 py-3 border-b border-border/40 shrink-0 bg-background/50 backdrop-blur-sm">
      {/* Left: Model + Mode selectors */}
      <div className="flex items-center gap-2">
        {/* Model selector */}
        <div className="relative" ref={modelRef}>
          <button
            onClick={() => { setModelOpen((v) => !v); setModeOpen(false); setExportOpen(false); }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/60 hover:bg-secondary border border-border/40 text-sm font-medium transition-all"
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" />
            <span>{currentModel.name}</span>
            <ChevronDown className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", modelOpen && "rotate-180")} />
          </button>

          {modelOpen && (
            <div className="absolute top-full left-0 mt-2 w-72 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3 pt-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Model</div>
              <div className="p-1">
                {MODELS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => { setModel(m.id as ModelId); setModelOpen(false); }}
                    className={cn(
                      "w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors",
                      m.id === model ? "bg-primary/10" : "hover:bg-accent"
                    )}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm">{m.name}</span>
                        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{m.provider}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>
                    </div>
                    {m.id === model && <Check className="w-4 h-4 text-primary shrink-0 mt-0.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Mode selector */}
        <div className="relative" ref={modeRef}>
          <button
            onClick={() => { setModeOpen((v) => !v); setModelOpen(false); setExportOpen(false); }}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/60 hover:bg-secondary border border-border/40 text-sm font-medium transition-all"
            title="AI personality mode"
          >
            <ModeIcon className={cn("w-3.5 h-3.5", currentMode.accent)} />
            <span className="hidden lg:inline">{currentMode.name.split(" ")[0]}</span>
            <ChevronDown className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", modeOpen && "rotate-180")} />
          </button>

          {modeOpen && (
            <div className="absolute top-full left-0 mt-2 w-72 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3 pt-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">Mode</div>
              <div className="p-1">
                {MODES.map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => { setMode(m.id as ModeId); setModeOpen(false); }}
                      className={cn(
                        "w-full flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors",
                        m.id === mode ? "bg-primary/10" : "hover:bg-accent"
                      )}
                    >
                      <Icon className={cn("w-4 h-4 mt-0.5 shrink-0", m.accent)} />
                      <div className="flex-1 min-w-0">
                        <span className="font-medium text-sm block">{m.name}</span>
                        <p className="text-xs text-muted-foreground mt-0.5">{m.description}</p>
                      </div>
                      {m.id === mode && <Check className="w-4 h-4 text-primary shrink-0 mt-1" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2">
        {conversationId && (
          <div className="relative" ref={exportRef}>
            <button
              onClick={() => { setExportOpen((v) => !v); setModelOpen(false); setModeOpen(false); }}
              className="w-9 h-9 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary border border-border/40 text-muted-foreground hover:text-foreground transition-all"
              title="Export chat"
            >
              <Download className="w-4 h-4" />
            </button>
            {exportOpen && (
              <div className="absolute top-full right-0 mt-2 w-44 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="p-1">
                  <button
                    onClick={() => { downloadText(conversationId, conversationTitle || "chat"); setExportOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-accent text-left transition-colors"
                  >
                    <FileText className="w-4 h-4 text-primary" /> Export as Text
                  </button>
                  <button
                    onClick={() => { downloadPdf(conversationId, conversationTitle || "chat"); setExportOpen(false); }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-accent text-left transition-colors"
                  >
                    <FileType className="w-4 h-4 text-primary" /> Export as PDF
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        <button
          onClick={onOpenSettings}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary border border-border/40 text-muted-foreground hover:text-foreground transition-all"
          title="Settings (memory, shortcuts)"
        >
          <Settings className="w-4 h-4" />
        </button>

        <button
          onClick={toggleTheme}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary border border-border/40 text-muted-foreground hover:text-foreground transition-all"
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
