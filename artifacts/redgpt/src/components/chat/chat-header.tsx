import { useState, useRef, useEffect } from "react";
import { Sparkles, Sun, Moon, Download, ChevronDown, Check } from "lucide-react";
import { useTheme } from "@/hooks/useTheme";
import { useModel, MODELS, type ModelId } from "@/hooks/useModel";
import { cn } from "@/lib/utils";

interface ChatHeaderProps {
  conversationId: number | null;
  conversationTitle?: string;
}

export default function ChatHeader({ conversationId, conversationTitle }: ChatHeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const { model, setModel, currentModel } = useModel();
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [modelMenuOpen]);

  const handleExport = async () => {
    if (!conversationId) return;
    try {
      const res = await fetch(`/api/openai/conversations/${conversationId}/export`);
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${conversationTitle?.replace(/[^a-z0-9]/gi, "_") || "chat"}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export error:", err);
    }
  };

  return (
    <div className="hidden md:flex items-center justify-between gap-3 px-6 py-3 border-b border-border/40 shrink-0 bg-background/50 backdrop-blur-sm">
      {/* Model selector */}
      <div className="relative" ref={menuRef}>
        <button
          onClick={() => setModelMenuOpen((v) => !v)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-secondary/60 hover:bg-secondary border border-border/40 text-sm font-medium transition-all"
        >
          <Sparkles className="w-3.5 h-3.5 text-primary" />
          <span>{currentModel.name}</span>
          <ChevronDown className={cn("w-3.5 h-3.5 text-muted-foreground transition-transform", modelMenuOpen && "rotate-180")} />
        </button>

        {modelMenuOpen && (
          <div className="absolute top-full left-0 mt-2 w-72 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50 animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="p-1">
              {MODELS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setModel(m.id as ModelId);
                    setModelMenuOpen(false);
                  }}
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

      {/* Right actions */}
      <div className="flex items-center gap-2">
        {conversationId && (
          <button
            onClick={handleExport}
            className="w-9 h-9 rounded-full flex items-center justify-center bg-secondary/60 hover:bg-secondary border border-border/40 text-muted-foreground hover:text-foreground transition-all"
            title="Export chat as text"
          >
            <Download className="w-4 h-4" />
          </button>
        )}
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
