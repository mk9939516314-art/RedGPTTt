import { useState, useEffect, useCallback } from "react";

const ENABLED_KEY = "redgpt_memory_enabled";
const CONTENT_KEY = "redgpt_memory_content";

export function useMemory() {
  const [enabled, setEnabledState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(ENABLED_KEY) === "true";
  });
  const [content, setContentState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    return localStorage.getItem(CONTENT_KEY) || "";
  });

  useEffect(() => {
    localStorage.setItem(ENABLED_KEY, enabled ? "true" : "false");
  }, [enabled]);

  useEffect(() => {
    localStorage.setItem(CONTENT_KEY, content);
  }, [content]);

  const setEnabled = useCallback((v: boolean) => setEnabledState(v), []);
  const setContent = useCallback((v: string) => setContentState(v), []);
  const clear = useCallback(() => {
    setContentState("");
    setEnabledState(false);
  }, []);

  return { enabled, setEnabled, content, setContent, clear };
}
