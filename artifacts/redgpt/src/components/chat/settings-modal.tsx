import { useEffect } from "react";
import { X, Brain, Keyboard, Trash2, Save } from "lucide-react";
import { useMemory } from "@/hooks/useMemory";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  initialTab?: "memory" | "shortcuts";
}

const SHORTCUTS = [
  { keys: ["Ctrl/⌘", "Shift", "O"], description: "New chat" },
  { keys: ["Ctrl/⌘", "Shift", "L"], description: "Toggle sidebar" },
  { keys: ["Ctrl/⌘", "Shift", "D"], description: "Toggle theme" },
  { keys: ["Ctrl/⌘", "/"],          description: "Show keyboard shortcuts" },
  { keys: ["/"],                    description: "Focus message input" },
  { keys: ["Enter"],                description: "Send message" },
  { keys: ["Shift", "Enter"],       description: "New line in message" },
  { keys: ["Esc"],                  description: "Close dialog / stop voice" },
];

export default function SettingsModal({ open, onClose, initialTab = "memory" }: SettingsModalProps) {
  const { enabled, setEnabled, content, setContent, clear } = useMemory();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        className="relative w-full max-w-2xl max-h-[85vh] overflow-hidden rounded-2xl bg-popover border border-border shadow-2xl animate-in zoom-in-95 slide-in-from-bottom-2 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-border/50">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Brain className="w-5 h-5 text-primary" /> Settings
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto max-h-[calc(85vh-65px)] divide-y divide-border/50">
          {/* Memory section */}
          <section className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-foreground flex items-center gap-2">
                  <Brain className="w-4 h-4 text-primary" /> Memory
                </h3>
                <p className="text-sm text-muted-foreground mt-1">
                  RedGPT will use these notes as context for every reply. Great for preferences, your name, your work, project details.
                </p>
              </div>
              <Switch checked={enabled} onCheckedChange={setEnabled} />
            </div>

            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="e.g. My name is Sam. I'm a TypeScript dev working on a React PWA. Prefer concise answers with code examples."
              className="min-h-[140px] resize-none bg-secondary/40 border-border/50 text-sm leading-relaxed"
              disabled={!enabled}
            />

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{content.length} / 2000 characters</span>
              <button
                onClick={clear}
                className="flex items-center gap-1.5 text-destructive hover:underline disabled:opacity-50 disabled:no-underline"
                disabled={!content && !enabled}
              >
                <Trash2 className="w-3 h-3" /> Clear memory
              </button>
            </div>
          </section>

          {/* Keyboard shortcuts */}
          <section className="p-6 space-y-3">
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-primary" /> Keyboard Shortcuts
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6">
              {SHORTCUTS.map((s, i) => (
                <div key={i} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span className="text-muted-foreground">{s.description}</span>
                  <div className="flex items-center gap-1">
                    {s.keys.map((k, ki) => (
                      <kbd
                        key={ki}
                        className="px-1.5 py-0.5 rounded-md bg-secondary border border-border/60 text-[10px] font-mono font-semibold text-foreground/80 min-w-[20px] text-center"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <div className="px-6 py-4 flex justify-end bg-card/30">
            <Button onClick={onClose} className="gap-1.5">
              <Save className="w-3.5 h-3.5" /> Done
            </Button>
          </div>
        </div>
      </div>

      <button
        className="absolute inset-0 -z-10"
        aria-label="Close settings"
        onClick={onClose}
      />
    </div>
  );
}
