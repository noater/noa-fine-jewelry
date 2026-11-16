
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("logger records safe information in a separate test file", async () => {
  const tempDir = await mkdtemp(
    join(tmpdir(), "noa-logger-test-")
  );

  const logFile = join(tempDir, "test.log");
  const previousLogFile = process.env.LOG_FILE;

  process.env.LOG_FILE = logFile;

  try {
    // Import after configuring the test log location.
    const { requestLogger, logServerError } =
      await import("../logger.js");

    const req = {
      method: "GET",
      route: { path: "/api/products/:id" },
      originalUrl:
        "/api/products/7?email=private@example.com",
    };

    const res = new EventEmitter();
    res.statusCode = 404;

    let nextCalled = false;

    requestLogger(req, res, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, true);

    // Simulate Express completing a request.
    res.emit("finish");

    // Simulate an error with a useful database code.
    const error = new Error("private@example.com");
    error.code = "P2025";

    logServerError("Product lookup failed", error);

    // Wait for asynchronous file writes to complete.
    let contents = "";

    for (let attempt = 0; attempt < 40; attempt++) {
      contents = await readFile(logFile, "utf8").catch(
        (error) => {
          if (error.code === "ENOENT") return "";
          throw error;
        }
      );

      if (
        contents.includes("WARN GET") &&
        contents.includes("Product lookup failed")
      ) {
        break;
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 50)
      );
    }

    assert.match(
      contents,
      /WARN GET \/api\/products\/:id 404/
    );

    assert.match(
      contents,
      /ERROR Product lookup failed: Error code=P2025/
    );

    // Sensitive information must not appear in the log.
    assert.doesNotMatch(
      contents,
      /private@example\.com/
    );

    assert.doesNotMatch(
      contents,
      /\?email=/
    );
  } finally {
    if (previousLogFile === undefined) {
      delete process.env.LOG_FILE;
    } else {
      process.env.LOG_FILE = previousLogFile;
    }

    await rm(tempDir, {
      recursive: true,
      force: true,
    });
  }
});
