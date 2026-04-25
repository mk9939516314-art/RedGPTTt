import OpenAI from "openai";

/**
 * Lazy-initialised OpenAI client.
 *
 * - Validates env vars on FIRST USE (not at module-load time), so the server
 *   can boot even when AI is not configured (e.g. healthcheck-only deploys,
 *   CI builds, partial Render setups).
 * - Accepts both the Replit-integration env var names
 *   (`AI_INTEGRATIONS_OPENAI_*`) and the standard names (`OPENAI_*`) so the
 *   same code works locally, on Replit, and on Render/Vercel/etc.
 */

let _client: OpenAI | null = null;

function resolveApiKey(): string {
  const key =
    process.env.AI_INTEGRATIONS_OPENAI_API_KEY ||
    process.env.OPENAI_API_KEY;
  if (!key) {
    throw new Error(
      "OpenAI API key is not configured. Set OPENAI_API_KEY (or AI_INTEGRATIONS_OPENAI_API_KEY) in your environment.",
    );
  }
  return key;
}

function resolveBaseURL(): string | undefined {
  // Base URL is OPTIONAL — only set if proxying through a custom gateway.
  return (
    process.env.AI_INTEGRATIONS_OPENAI_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    undefined
  );
}

function getClient(): OpenAI {
  if (_client) return _client;
  _client = new OpenAI({
    apiKey: resolveApiKey(),
    baseURL: resolveBaseURL(),
  });
  return _client;
}

/**
 * The exported `openai` is a Proxy that lazily delegates to the real client.
 * Existing call sites like `openai.chat.completions.create(...)` keep working
 * unchanged — initialisation just happens on first property access.
 */
export const openai: OpenAI = new Proxy({} as OpenAI, {
  get(_target, prop, receiver) {
    const client = getClient();
    const value = Reflect.get(client as unknown as object, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
}) as OpenAI;
