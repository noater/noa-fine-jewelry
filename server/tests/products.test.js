
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../app.js";

// Send a request using a temporary Express server.
async function requestProducts(findMany) {
  const fakeDatabase = {
    product: {
      findMany,
    },
  };

  const app = createApp(fakeDatabase);
  const server = app.listen(0);

  await once(server, "listening");

  try {
    const port = server.address().port;

    const response = await fetch(
      `http://localhost:${port}/api/products`
    );

    return {
      status: response.status,
      body: await response.json(),
    };
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}

test("GET /api/products returns products with images", async () => {
  const sampleProducts = [
    {
      id: 1,
      name: "Test Gold Ring",
      price: 800,
      images: [
        {
          id: 1,
          imagePath: "/images/test-ring.jpeg",
          altText: "Gold ring",
          sortOrder: 0,
        },
      ],
    },
  ];

  let receivedQuery;

  const result = await requestProducts(async (query) => {
    receivedQuery = query;
    return sampleProducts;
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, sampleProducts);

  // Verify that products and images are retrieved in order.
  assert.deepEqual(receivedQuery, {
    orderBy: { id: "asc" },
    include: {
      images: {
        orderBy: [
          { sortOrder: "asc" },
          { id: "asc" },
        ],
      },
    },
  });
});

test("GET /api/products allows an empty product list", async () => {
  const result = await requestProducts(async () => []);

  assert.equal(result.status, 200);
  assert.deepEqual(result.body, []);
});

test("GET /api/products returns 500 on database failure", async () => {
  const result = await requestProducts(async () => {
    throw new Error("Simulated database failure");
  });

  assert.equal(result.status, 500);
  assert.deepEqual(result.body, {
    error: "Could not load products",
  });
});
