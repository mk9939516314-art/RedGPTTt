#!/usr/bin/env node
/**
 * Ensures the workspace is installed with pnpm regardless of whether the user
 * invoked `npm install`, `yarn install`, or `pnpm install`.
 *
 * Why: this is a pnpm workspace (see `pnpm-workspace.yaml`). Workspace
 * packages like `@workspace/db` only resolve when installed by pnpm. But
 * deployment platforms (Render, Vercel, Heroku, etc.) often default to
 * `npm install` as the build step.
 *
 * Behavior:
 *   - When invoked from pnpm: no-op (exit 0).
 *   - When invoked from npm/yarn/other: bootstrap pnpm via corepack, then
 *     run a real `pnpm install --frozen-lockfile` so workspace dependencies
 *     are properly resolved. Then exit 0 so the host package manager
 *     continues without erroring.
 */

import { execSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

const userAgent = process.env.npm_config_user_agent || "";
const invokedByPnpm = userAgent.startsWith("pnpm/");

// Avoid recursion: if WE invoked pnpm, don't re-run.
if (process.env.SKIP_ENSURE_PNPM === "1") {
  process.exit(0);
}

if (invokedByPnpm) {
  // Native pnpm install — nothing to do.
  process.exit(0);
}

console.log(
  "[ensure-pnpm] Detected non-pnpm install. Bootstrapping pnpm via corepack…",
);

function run(cmd, args, opts = {}) {
  const result = spawnSync(cmd, args, {
    stdio: "inherit",
    cwd: projectRoot,
    env: { ...process.env, SKIP_ENSURE_PNPM: "1" },
    shell: process.platform === "win32",
    ...opts,
  });
  return result.status ?? 1;
}

function commandExists(cmd) {
  try {
    execSync(process.platform === "win32" ? `where ${cmd}` : `command -v ${cmd}`, {
      stdio: "ignore",
    });
    return true;
  } catch {
    return false;
  }
}

// 1. Make sure corepack is enabled.
if (commandExists("corepack")) {
  run("corepack", ["enable"]);
} else {
  console.warn(
    "[ensure-pnpm] corepack not available — falling back to global npm install of pnpm",
  );
  const code = run("npm", ["install", "-g", "pnpm@10.26.1"]);
  if (code !== 0) {
    console.error("[ensure-pnpm] Failed to install pnpm globally");
    process.exit(0); // don't block the host install
  }
}

// 2. Activate the project's pinned pnpm version (matches pnpm-lock.yaml).
if (commandExists("corepack")) {
  run("corepack", ["prepare", "pnpm@10.26.1", "--activate"]);
}

// 3. Run the real pnpm install.
const lockExists = existsSync(path.join(projectRoot, "pnpm-lock.yaml"));
const args = lockExists ? ["install", "--frozen-lockfile"] : ["install"];

console.log(`[ensure-pnpm] Running: pnpm ${args.join(" ")}`);
const code = run("pnpm", args);

if (code !== 0) {
  console.error(
    "[ensure-pnpm] pnpm install failed. The host package manager will continue, but the workspace may be incomplete.",
  );
}

// Always exit 0 so the host package manager (npm/yarn) doesn't abort.
process.exit(0);
