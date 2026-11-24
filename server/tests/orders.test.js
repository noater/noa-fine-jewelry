
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createApp } from "../app.js";

test("POST /api/orders saves an order using database prices", async () => {
  let savedOrderData = null;

  const mockDatabase = {
    async $transaction(callback) {
      return callback({
        product: {
          async findMany({ where }) {
            // Only active products should be available.
            assert.equal(where.deletedAt, null);
            assert.deepEqual(where.id.in, [101]);

            return [
              {
                id: 101,
                name: "Test Gold Ring",
                price: 475,
                requiresSize: true,
              },
            ];
          },
        },

        order: {
          async create({ data }) {
            savedOrderData = data;

            return {
              id: 501,
              ...data,
              createdAt: new Date("2026-11-24T12:00:00Z"),
              items: data.items.create,
            };
          },
        },
      });
    },
  };

  const server = createApp(mockDatabase).listen(
    0,
    "127.0.0.1"
  );

  try {
    await once(server, "listening");

    const url =
      `http://127.0.0.1:${server.address().port}` +
      "/api/orders";

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        customerName: "Test Customer",
        customerEmail: "test@example.com",
        shippingAddress: "10 Test Street",
        shippingCity: "Ramat Gan",
        shippingCountry: "Israel",
        items: [
          {
            productId: 101,
            quantity: 2,
            goldColor: "Yellow",
            ringSize: "7",
          },
        ],
      }),
    });

    assert.equal(response.status, 201);

    const result = await response.json();

    // The server calculates 475 x 2 = 950.
    assert.equal(result.orderId, 501);
    assert.equal(result.totalAmount, 950);
    assert.equal(result.currency, "USD");
    assert.equal(result.status, "NEW");

    // Verify what would be saved in PostgreSQL.
    assert.equal(savedOrderData.totalAmount, 950);
    assert.equal(savedOrderData.items.create.length, 1);
    assert.equal(
      savedOrderData.items.create[0].unitPrice,
      475
    );
    assert.equal(
      savedOrderData.items.create[0].quantity,
      2
    );
  } finally {
    await new Promise((resolve) =>
      server.close(resolve)
    );
  }
});

test("POST /api/orders rejects archived products and fake prices", async () => {
  let productLookups = 0;

  const mockDatabase = {
    async $transaction(callback) {
      return callback({
        product: {
          async findMany({ where }) {
            productLookups++;

            // The API must request active products only.
            assert.equal(where.deletedAt, null);
            assert.deepEqual(where.id.in, [101]);

            // Simulate an archived product:
            // it is excluded from the query results.
            return [];
          },
        },

        order: {
          async create() {
            assert.fail("An invalid order must not be saved");
          },
        },
      });
    },
  };

  const server = createApp(mockDatabase).listen(
    0,
    "127.0.0.1"
  );

  try {
    await once(server, "listening");

    const url =
      `http://127.0.0.1:${server.address().port}` +
      "/api/orders";

    const orderData = {
      customerName: "Test Customer",
      customerEmail: "test@example.com",
      shippingAddress: "10 Test Street",
      shippingCity: "Ramat Gan",
      shippingCountry: "Israel",
      items: [
        {
          productId: 101,
          quantity: 1,
          goldColor: "Yellow",
          ringSize: "7",
        },
      ],
    };

    async function submitOrder(data) {
      return fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(data),
      });
    }

    // Reject an extra price supplied by the browser.
    const fakePriceResponse = await submitOrder({
      ...orderData,
      items: [
        {
          ...orderData.items[0],
          price: 1,
        },
      ],
    });

    assert.equal(fakePriceResponse.status, 400);
    assert.equal(productLookups, 0);

    // Reject an archived product.
    const archivedResponse = await submitOrder(orderData);

    assert.equal(archivedResponse.status, 400);
    assert.equal(productLookups, 1);
  } finally {
    await new Promise((resolve) =>
      server.close(resolve)
    );
  }
});

test("POST /api/orders rejects invalid quantities and missing ring sizes", async () => {
  let productLookups = 0;

  const mockDatabase = {
    async $transaction(callback) {
      return callback({
        product: {
          async findMany() {
            productLookups++;

            return [
              {
                id: 101,
                name: "Test Gold Ring",
                price: 475,
                requiresSize: true,
              },
            ];
          },
        },

        order: {
          async create() {
            assert.fail("Invalid orders must not be saved");
          },
        },
      });
    },
  };

  const server = createApp(mockDatabase).listen(
    0,
    "127.0.0.1"
  );

  try {
    await once(server, "listening");

    const url =
      `http://127.0.0.1:${server.address().port}` +
      "/api/orders";

    const validOrder = {
      customerName: "Test Customer",
      customerEmail: "test@example.com",
      shippingAddress: "10 Test Street",
      shippingCity: "Ramat Gan",
      shippingCountry: "Israel",
      items: [
        {
          productId: 101,
          quantity: 1,
          goldColor: "Yellow",
          ringSize: "7",
        },
      ],
    };

    async function submitOrder(order) {
      return fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(order),
      });
    }

    // Quantity zero must be rejected.
    const invalidQuantity = await submitOrder({
      ...validOrder,
      items: [
        {
          ...validOrder.items[0],
          quantity: 0,
        },
      ],
    });

    assert.equal(invalidQuantity.status, 400);
    assert.equal(productLookups, 0);

    // Ring size is required for products that need sizing.
    const missingSize = await submitOrder({
      ...validOrder,
      items: [
        {
          ...validOrder.items[0],
          ringSize: "",
        },
      ],
    });

    assert.equal(missingSize.status, 400);
    assert.equal(productLookups, 1);
  } finally {
    await new Promise((resolve) =>
      server.close(resolve)
    );
  }
});
