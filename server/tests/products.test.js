
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import app from "../app.js";
import { prisma } from "../db.js";

test("GET /api/products returns an array of products", async () => {
  const server = app.listen(0);
  await once(server, "listening");

  try {
    const port = server.address().port;

    const response = await fetch(
      `http://localhost:${port}/api/products`
    );

    assert.equal(response.status, 200);

    const products = await response.json();

    assert.ok(Array.isArray(products));

    for (const product of products) {
      assert.equal(typeof product.name, "string");
      assert.equal(typeof product.price, "number");
    }
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });

    await prisma.$disconnect();
  }
});
