import { useEffect } from "react";

export interface ShortcutHandlers {
  onNewChat?: () => void;
  onFocusInput?: () => void;
  onToggleSidebar?: () => void;
  onShowShortcuts?: () => void;
  onToggleTheme?: () => void;
}

function isTypingTarget(target: EventTarget | null) {
  if (!target) return false;
  const el = target as HTMLElement;
  const tag = el.tagName?.toLowerCase();
  return tag === "input" || tag === "textarea" || el.isContentEditable;
}

export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;

      // Ctrl/Cmd + / -> show shortcuts (works anywhere)
      if (meta && e.key === "/") {
        e.preventDefault();
        handlers.onShowShortcuts?.();
        return;
      }

      // Ctrl/Cmd + Shift + O -> new chat
      if (meta && e.shiftKey && (e.key === "o" || e.key === "O")) {
        e.preventDefault();
        handlers.onNewChat?.();
        return;
      }

      // Ctrl/Cmd + Shift + L -> toggle sidebar
      if (meta && e.shiftKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        handlers.onToggleSidebar?.();
        return;
      }

      // Ctrl/Cmd + Shift + D -> toggle theme
      if (meta && e.shiftKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        handlers.onToggleTheme?.();
        return;
      }

      // "/" alone -> focus input (only when not typing)
      if (e.key === "/" && !meta && !e.shiftKey && !isTypingTarget(e.target)) {
        e.preventDefault();
        handlers.onFocusInput?.();
        return;
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handlers]);
}
