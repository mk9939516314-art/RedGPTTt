import { GoogleGenAI } from "@google/genai";

/**
 * Lazy-initialised Gemini client.
 *
 * - Validates env vars on FIRST USE (not at module-load time), so the server
 *   can boot even when AI is not configured.
 * - Accepts both the Replit-integration env var names
 *   (`AI_INTEGRATIONS_GEMINI_*`) and the standard names (`GEMINI_API_KEY`,
 *   `GOOGLE_API_KEY`) so the same code works locally, on Replit, and on
 *   Render/Vercel/etc.
 */

let _client: GoogleGenAI | null = null;

function resolveApiKey(): string {
  const key =
    process.env.AI_INTEGRATIONS_GEMINI_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY;
  if (!key) {
    throw new Error(
      "Gemini API key is not configured. Set GEMINI_API_KEY (or AI_INTEGRATIONS_GEMINI_API_KEY) in your environment.",
    );
  }
  return key;
}

function resolveBaseURL(): string | undefined {
  return (
    process.env.AI_INTEGRATIONS_GEMINI_BASE_URL ||
    process.env.GEMINI_BASE_URL ||
    undefined
  );
}

function getClient(): GoogleGenAI {
  if (_client) return _client;
  const baseUrl = resolveBaseURL();
  _client = new GoogleGenAI({
    apiKey: resolveApiKey(),
    httpOptions: baseUrl
      ? {
          apiVersion: "",
          baseUrl,
        }
      : undefined,
  });
  return _client;
}

/**
 * The exported `ai` is a Proxy that lazily delegates to the real client.
 * Existing call sites keep working unchanged.
 */
export const ai: GoogleGenAI = new Proxy({} as GoogleGenAI, {
  get(_target, prop, receiver) {
    const client = getClient();
    const value = Reflect.get(client as unknown as object, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
}) as GoogleGenAI;
