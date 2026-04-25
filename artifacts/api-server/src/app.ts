import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import path from "node:path";
import fs from "node:fs";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "./middlewares/clerkProxyMiddleware";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.disable("x-powered-by");
app.set("trust proxy", true);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

app.use(cors({ credentials: true, origin: true }));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

// Clerk auth is OPTIONAL. Only mount the middleware when keys are configured;
// otherwise requests pass through anonymously (routes that need auth check
// `getAuth(req)?.userId` and respond accordingly).
const clerkConfigured = Boolean(
  process.env.CLERK_PUBLISHABLE_KEY ||
    process.env.VITE_CLERK_PUBLISHABLE_KEY ||
    process.env.CLERK_SECRET_KEY,
);

if (clerkConfigured) {
  // The Clerk SDK reads CLERK_PUBLISHABLE_KEY (not VITE_CLERK_PUBLISHABLE_KEY).
  // Mirror the VITE_ value into the bare name if only the VITE_ one was provided.
  if (!process.env.CLERK_PUBLISHABLE_KEY && process.env.VITE_CLERK_PUBLISHABLE_KEY) {
    process.env.CLERK_PUBLISHABLE_KEY = process.env.VITE_CLERK_PUBLISHABLE_KEY;
  }
  app.use(clerkMiddleware());
} else {
  logger.warn(
    "Clerk env vars not set — running in anonymous/guest mode (no sign-in)",
  );
}

// All API routes are mounted under /api so they don't collide with the SPA's client-side routes.
app.use("/api", router);

// ---------------------------------------------------------------------------
// Static frontend serving (production / single-process deploys)
// ---------------------------------------------------------------------------
// Serve the built React SPA when it exists. This lets a single Express
// process serve both the API and the UI on the same port (Render/Vercel/etc).
// In Replit dev, Vite serves the frontend on its own port via the artifacts
// system, so this branch is a no-op there.

function resolveFrontendDist(): string | null {
  const candidates: string[] = [];

  // Explicit override (most flexible)
  if (process.env.FRONTEND_DIST) {
    candidates.push(path.resolve(process.env.FRONTEND_DIST));
  }

  // When running the bundled server: artifacts/api-server/dist/index.mjs
  candidates.push(path.resolve(__dirname, "../../redgpt/dist/public"));
  // When running from project root via `node artifacts/api-server/dist/index.mjs`
  candidates.push(path.resolve(process.cwd(), "artifacts/redgpt/dist/public"));
  // When running from artifacts/api-server
  candidates.push(path.resolve(process.cwd(), "../redgpt/dist/public"));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(path.join(candidate, "index.html"))) {
        return candidate;
      }
    } catch {
      // ignore
    }
  }
  return null;
}

const frontendDist = resolveFrontendDist();

if (frontendDist) {
  logger.info({ frontendDist }, "Serving built frontend");

  // Cache hashed assets aggressively, never cache index.html
  app.use(
    express.static(frontendDist, {
      index: false,
      maxAge: "1y",
      etag: true,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }),
  );

  const indexHtmlPath = path.join(frontendDist, "index.html");

  // SPA fallback for client-side routing.
  // Express 5: avoid "*" — use a regex that excludes /api and /assets so we
  // never accidentally swallow API or asset requests.
  app.get(/^(?!\/api(?:\/|$))(?!\/assets\/).*/, (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET") return next();
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(indexHtmlPath, (err) => {
      if (err) next(err);
    });
  });
} else {
  logger.info("No built frontend found — running API-only mode (dev or backend-only deploy)");
}

// ---------------------------------------------------------------------------
// Global error handler — last middleware. Always returns JSON for /api routes.
// ---------------------------------------------------------------------------
app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err, url: req.url, method: req.method }, "Unhandled error");
  if (res.headersSent) return;
  const status = typeof err?.status === "number" ? err.status : 500;
  const message =
    process.env.NODE_ENV === "production" && status === 500
      ? "Internal server error"
      : err?.message || "Internal server error";
  res.status(status).json({ error: message });
});

// ---------------------------------------------------------------------------
// Process-level safety nets — never crash on unhandled rejections.
// ---------------------------------------------------------------------------
process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection");
});
process.on("uncaughtException", (err) => {
  logger.error({ err }, "Uncaught exception");
});

export default app;
