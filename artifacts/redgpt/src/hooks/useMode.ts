import { useState, useEffect, useCallback } from "react";
import { GraduationCap, Code2, Sparkles, Zap, MessageSquare, type LucideIcon } from "lucide-react";

export type ModeId = "general" | "coding" | "teacher" | "creative" | "fast";

export interface ModeInfo {
  id: ModeId;
  name: string;
  description: string;
  icon: LucideIcon;
  accent: string;
}

export const MODES: ModeInfo[] = [
  { id: "general",  name: "General Assistant", description: "Balanced, helpful, all-purpose answers", icon: MessageSquare,  accent: "text-blue-400" },
  { id: "coding",   name: "Coding Expert",     description: "Production-grade code, explanations, tests", icon: Code2,     accent: "text-emerald-400" },
  { id: "teacher",  name: "Teacher",           description: "Step-by-step explanations with examples",   icon: GraduationCap, accent: "text-amber-400" },
  { id: "creative", name: "Creative Writer",   description: "Vivid prose, stories, copy, scripts",       icon: Sparkles,  accent: "text-fuchsia-400" },
  { id: "fast",     name: "Fast Mode",         description: "Ultra-short, no fluff, direct answers",     icon: Zap,       accent: "text-yellow-400" },
];

const STORAGE_KEY = "redgpt_mode";

function getInitial(): ModeId {
  if (typeof window === "undefined") return "general";
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored && MODES.some((m) => m.id === stored)) return stored as ModeId;
  return "general";
}

export function useMode() {
  const [mode, setModeState] = useState<ModeId>(() => getInitial());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, mode);
  }, [mode]);

  const setMode = useCallback((m: ModeId) => setModeState(m), []);
  const currentMode = MODES.find((m) => m.id === mode) || MODES[0];

  return { mode, setMode, modes: MODES, currentMode };
}
