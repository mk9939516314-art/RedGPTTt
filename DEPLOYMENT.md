# Deploying RedGPT

This project is a **pnpm workspace** containing:

- `artifacts/redgpt` — React + Vite frontend (the chat UI)
- `artifacts/api-server` — Express server (REST + SSE streaming)
- `lib/*` — shared TypeScript packages (DB schema, OpenAPI client, integrations)

It runs as a **single Node.js process** that serves both the API and the
built frontend on the same port — making it deployable on any Node host.

---

## TL;DR

```bash
npm install        # bootstraps pnpm and installs the workspace
npm run build      # builds the frontend AND the API server bundle
npm start          # starts node artifacts/api-server/dist/index.mjs on $PORT
```

That's it — works on Render, Railway, Fly.io, your own VPS, anything that
runs Node 20+.

---

## Required environment variables

Copy [`.env.example`](./.env.example) into `.env` (local) or set them on your
host. The minimum needed to boot:

| Variable                     | Required? | Purpose                                              |
| ---------------------------- | --------- | ---------------------------------------------------- |
| `PORT`                       | yes       | Port the Express server listens on (host injects)   |
| `NODE_ENV`                   | yes       | Set to `production` for production deploys           |
| `DATABASE_URL`               | yes\*     | Postgres connection string (chat history)            |
| `SESSION_SECRET`             | yes       | Random 32+ char string                               |
| `OPENAI_API_KEY`             | yes\*     | OpenAI API key (chat, vision, DALL-E)                |
| `GEMINI_API_KEY`             | optional  | Google Gemini API key (only needed for Gemini model) |
| `VITE_CLERK_PUBLISHABLE_KEY` | optional  | Clerk publishable key (sign-in)                      |
| `CLERK_SECRET_KEY`           | optional  | Clerk secret key (sign-in)                           |

\* Marked "yes" but the server **boots** without them — `/api/healthz` and
the SPA will still respond. Endpoints that need them return a clear error
message instead of crashing the process. This means you can deploy first
and add secrets second.

The legacy names `AI_INTEGRATIONS_OPENAI_API_KEY` and
`AI_INTEGRATIONS_GEMINI_API_KEY` are also accepted (used inside Replit).

If you skip Clerk, the app still runs — users just stay in guest mode
(limited free messages, no saved history).

---

## Deploying to Render (recommended)

The repo includes a [`render.yaml`](./render.yaml) blueprint.

### Option A — Blueprint (1-click)

1. Push this repo to GitHub.
2. In the Render dashboard, click **New → Blueprint**, point it at your repo.
3. Render reads `render.yaml`, creates the web service, and prompts you for
   the env vars marked `sync: false` (your API keys + database URL).
4. Add a Postgres database (Render → New → PostgreSQL → Starter) and copy
   its Internal Database URL into `DATABASE_URL` in the Environment tab.
5. Push the database schema once: open the service shell and run
   `pnpm --filter @workspace/db run push`.

### Option B — Manual

1. **New → Web Service**, connect your repo.
2. Settings:
   - **Environment:** Node
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/healthz`
3. Set the env vars from the table above.
4. Deploy.

### Pushing the database schema

After your first deploy (or whenever you change `lib/db/src/schema/*.ts`):

```bash
# From your local machine, with DATABASE_URL pointing at the Render DB:
pnpm --filter @workspace/db run push
```

Or use Render's Shell tab on the web service.

---

## Deploying to Vercel

A [`vercel.json`](./vercel.json) is included.

> ⚠️ **Important caveat for Vercel:** the chat uses **Server-Sent Events
> (SSE) streaming**. Vercel functions on the Hobby plan time out after
> **10 seconds** and on the Pro plan after **60 seconds** (we've configured
> `maxDuration: 60` for you). Long replies may be cut off on Hobby. For
> uninterrupted streaming, **Render is the better fit**.

1. Push to GitHub.
2. Import the repo at <https://vercel.com/new>.
3. Vercel auto-detects `vercel.json`.
4. Add env vars in Project Settings → Environment Variables (same table as above).
5. Deploy.

---

## Deploying to a VPS / Docker / anywhere else

Anywhere that can run Node 20+:

```bash
git clone <your-repo> redgpt
cd redgpt
npm install
npm run build
PORT=3000 NODE_ENV=production npm start
```

Reverse-proxy with nginx/Caddy/Traefik in front for TLS.

---

## Local development

In Replit, the workflows run automatically (Vite dev server + tsx-watched
API server). For local development outside Replit:

```bash
# Terminal 1 — API server (auto-rebuild & restart)
cd artifacts/api-server && PORT=8080 pnpm run dev

# Terminal 2 — Vite dev server (hot reload)
cd artifacts/redgpt && PORT=5173 BASE_PATH=/ pnpm run dev
```

Then visit <http://localhost:5173>.

---

## Troubleshooting

**Build fails with "Use pnpm instead"**
The bootstrap script enables pnpm via corepack. Make sure your host has
Node 20+ (corepack ships with it). On older Node versions, run
`npm install -g pnpm@10.26.1` first.

**`/api/openai/conversations` returns 500**
You likely haven't pushed the DB schema. Run
`pnpm --filter @workspace/db run push` against your `DATABASE_URL`.

**Image Studio returns 503 "not configured"**
Set `AI_INTEGRATIONS_OPENAI_API_KEY` and redeploy.

**Frontend loads but Clerk sign-in is blank**
Set `VITE_CLERK_PUBLISHABLE_KEY` (Clerk publishable key, starts with
`pk_live_` or `pk_test_`) and rebuild — Vite bakes `VITE_*` vars into the
bundle at build time, not runtime.

**SSE stream cuts off after 60s on Vercel**
Move to Render or another long-running host. Vercel functions have hard
timeout limits.
