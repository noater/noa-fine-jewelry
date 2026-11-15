
import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const logFile = fileURLToPath(
  new URL("./logs/server.log", import.meta.url)
);

// Write one entry to the log file.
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

    // Use the matched route, not the full URL.
    // This avoids logging query parameters.
    const route = req.route?.path ?? "[unmatched]";

    void writeLog(
      "INFO",
      `${req.method} ${route} ${res.statusCode} ${duration.toFixed(1)}ms`
    );
  });

  next();
}

// Log errors without storing sensitive error details.
export function logServerError(context, error) {
  const errorType =
    error instanceof Error ? error.name : "UnknownError";

  void writeLog("ERROR", `${context}: ${errorType}`);
}
