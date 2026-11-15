
import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { requestLogger } from "../logger.js";

const logFile = fileURLToPath(
  new URL("../logs/server.log", import.meta.url)
);

test("request logger records requests without query parameters", async () => {
  const route = `/logging-test-${Date.now()}-${process.pid}`;

  // Simulate an incoming request containing private information.
  const req = {
    method: "GET",
    route: { path: route },
    originalUrl: `${route}?email=private@example.com`,
  };

  const res = new EventEmitter();
  res.statusCode = 200;

  let nextCalled = false;

  requestLogger(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);

  // Simulate Express finishing the response.
  res.emit("finish");

  // File writing is asynchronous, so check until the entry appears.
  let entry = "";

  for (let attempt = 0; attempt < 40; attempt++) {
    const contents = await readFile(logFile, "utf8").catch(
      (error) => {
        if (error.code === "ENOENT") return "";
        throw error;
      }
    );

    entry =
      contents.split("\n").find((line) => line.includes(route)) || "";

    if (entry) break;

    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  assert.ok(entry, "Expected a request log entry");
  assert.match(entry, /INFO GET .* 200 /);
  assert.doesNotMatch(entry, /private@example.com/);
});
