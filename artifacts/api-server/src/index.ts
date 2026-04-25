import app from "./app";
import { logger } from "./lib/logger";

// Detect serverless environments where we should NOT call app.listen().
// In those cases the platform mounts the exported Express app directly.
const isServerless =
  process.env.VERCEL === "1" ||
  Boolean(process.env.VERCEL_ENV) ||
  process.env.AWS_LAMBDA_FUNCTION_NAME !== undefined ||
  process.env.NETLIFY === "true";

if (!isServerless) {
  const rawPort = process.env["PORT"];

  if (!rawPort) {
    throw new Error(
      "PORT environment variable is required but was not provided.",
    );
  }

  const port = Number(rawPort);

  if (Number.isNaN(port) || port <= 0) {
    throw new Error(`Invalid PORT value: "${rawPort}"`);
  }

  app.listen(port, (err) => {
    if (err) {
      logger.error({ err }, "Error listening on port");
      process.exit(1);
    }

    logger.info({ port }, "Server listening");
  });
} else {
  logger.info("Detected serverless runtime — exporting Express app without calling listen()");
}

// Export the Express app as default so serverless platforms (Vercel, Netlify,
// AWS Lambda via @vendia/serverless-express, etc.) can mount it directly.
export default app;
