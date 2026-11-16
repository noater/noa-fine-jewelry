

import { appendFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Tests can use a separate log file through LOG_FILE.
const logFile = process.env.LOG_FILE
  ? resolve(process.env.LOG_FILE)
  : fileURLToPath(
      new URL("./logs/server.log", import.meta.url)
    );

// Write a timestamped entry to the log file.
async function writeLog(level, message) {
  try {
    await mkdir(dirname(logFile), { recursive: true });

    const entry =
      `${new Date().toISOString()} ${level} ${message}\n`;

    await appendFile(logFile, entry, "utf8");
  } catch {
    console.error("Unable to write server log.");
  }
}

// Record completed HTTP requests.
export function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();

  res.once("finish", () => {
    const duration =
      Number(process.hrtime.bigint() - start) / 1_000_000;

    // Use route patterns to avoid logging sensitive URLs.
    const route = req.route?.path ?? "[unmatched]";

    // Distinguish successful, rejected, and failed requests.
    const level =
      res.statusCode >= 500
        ? "ERROR"
        : res.statusCode >= 400
          ? "WARN"
          : "INFO";

    void writeLog(
      level,
      `${req.method} ${route} ${res.statusCode} ${duration.toFixed(1)}ms`
    );
  });

  next();
}

// Record useful error information without raw messages or stacks.
export function logServerError(context, error) {
  const errorName =
    error instanceof Error ? error.name : "UnknownError";

  // Keep short technical codes, such as Prisma's P2025.
  const errorCode =
    typeof error?.code === "string" &&
    /^[A-Za-z0-9_-]{1,32}$/.test(error.code)
      ? error.code
      : "none";

  void writeLog(
    "ERROR",
    `${context}: ${errorName} code=${errorCode}`
  );
}
