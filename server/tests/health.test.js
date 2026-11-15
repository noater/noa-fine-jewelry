
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../app.js";

test("GET /api/health returns a successful response", async () => {
  const app = createApp({});
  const server = app.listen(0);

  await once(server, "listening");

  try {
    const port = server.address().port;

    const response = await fetch(
      `http://localhost:${port}/api/health`
    );

    assert.equal(response.status, 200);

    const data = await response.json();

    assert.equal(data.status, "ok");
    assert.equal(
      data.message,
      "NOA Fine Jewelry API is running"
    );
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
});
