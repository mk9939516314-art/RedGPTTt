import { useState, useEffect, useCallback } from "react";

export type ModelId = "gpt-5.2" | "gemini-3-flash-preview";

export interface ModelInfo {
  id: ModelId;
  name: string;
  provider: "OpenAI" | "Google";
  description: string;
}

export const MODELS: ModelInfo[] = [
  {
    id: "gpt-5.2",
    name: "GPT-5.2",
    provider: "OpenAI",
    description: "Most capable model, best for reasoning and analysis",
  },
  {
    id: "gemini-3-flash-preview",
    name: "Gemini 3 Flash",
    provider: "Google",
    description: "Fast and efficient, great for everyday tasks",
  },
];

const STORAGE_KEY = "redgpt_model";

function getInitialModel(): ModelId {
  if (typeof window === "undefined") return "gpt-5.2";
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "gpt-5.2" || stored === "gemini-3-flash-preview") return stored;
  return "gpt-5.2";
}

export function useModel() {
  const [model, setModelState] = useState<ModelId>(() => getInitialModel());

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, model);
  }, [model]);

  const setModel = useCallback((m: ModelId) => setModelState(m), []);

  return { model, setModel, models: MODELS, currentModel: MODELS.find((m) => m.id === model)! };
}
