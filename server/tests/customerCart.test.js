import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";

const TEST_SECRET = "noa-customer-cart-test-secret-not-for-production-2026";

process.env.CUSTOMER_JWT_SECRET = TEST_SECRET;

function makeCustomerCookie(id = 21, options = {}) {
  const token = jwt.sign({ sub: String(id) }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: options.expiresIn ?? "1h",
    issuer: "noa-fine-jewelry",
    audience: "noa-customer",
  });

  return `customer_session=${token}`;
}

function makeTestApp({
  user = {
    id: 21,
    email: "customer@example.com",
    role: "CUSTOMER",
  },
  findCartItems = async () => [],
  findProduct = async () => ({
    id: 3,
    requiresSize: true,
  }),
  saveCartItem = async ({ create }) => ({
    productId: create.productId,
    quantity: create.quantity,
    goldColor: create.goldColor,
    ringSize: create.ringSize,
  }),
  updateCartItem = async () => ({ count: 1 }),
  deleteCartItem = async () => ({ count: 1 }),
} = {}) {
  return createApp({
    user: {
      findUnique: async () => user,
    },
    product: {
      findFirst: findProduct,
    },
    cartItem: {
      findMany: findCartItems,
      upsert: saveCartItem,
      updateMany: updateCartItem,
      deleteMany: deleteCartItem,
    },
  });
}

test("Guests cannot access customer carts", async () => {
  const app = makeTestApp();

  const response = await request(app).get("/api/cart");

  assert.equal(response.status, 401);
});

test("Customers retrieve only their own cart items", async () => {
  let receivedQuery;

  const app = makeTestApp({
    findCartItems: async (query) => {
      receivedQuery = query;

      return [
        {
          id: 41,
          productId: 3,
          quantity: 1,
          goldColor: "Yellow Gold",
          ringSize: "7",
        },
        {
          id: 42,
          productId: 3,
          quantity: 2,
          goldColor: "White Gold",
          ringSize: "8",
        },
      ];
    },
  });

  const response = await request(app)
    .get("/api/cart?userId=999")
    .set("Cookie", makeCustomerCookie());

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    items: [
      {
        id: 41,
        productId: 3,
        quantity: 1,
        goldColor: "Yellow Gold",
        ringSize: "7",
      },
      {
        id: 42,
        productId: 3,
        quantity: 2,
        goldColor: "White Gold",
        ringSize: "8",
      },
    ],
  });

  // The server must use the authenticated customer's ID,
  // never a user ID supplied in the URL.
  assert.equal(receivedQuery.where.userId, 21);

  assert.deepEqual(receivedQuery.select, {
    id: true,
    productId: true,
    quantity: true,
    goldColor: true,
    ringSize: true,
  });

  // Private shopping carts must not be cached.
  assert.equal(response.headers["cache-control"], "no-store");
});

test("Administrators cannot access customer carts", async () => {
  const app = makeTestApp({
    user: {
      id: 1,
      email: "admin@example.com",
      role: "ADMIN",
    },
  });

  const response = await request(app)
    .get("/api/cart")
    .set("Cookie", makeCustomerCookie(1));

  assert.equal(response.status, 401);
});

test("Expired customer sessions cannot access carts", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .get("/api/cart")
    .set("Cookie", makeCustomerCookie(21, { expiresIn: -10 }));

  assert.equal(response.status, 401);
});

test("Database failures do not expose private cart data", async () => {
  const app = makeTestApp({
    findCartItems: async () => {
      throw new Error("Simulated database failure");
    },
  });

  const response = await request(app)
    .get("/api/cart")
    .set("Cookie", makeCustomerCookie());

  assert.equal(response.status, 500);

  assert.deepEqual(response.body, {
    error: "Could not load your shopping cart",
  });

  assert.equal(response.headers["cache-control"], "no-store");
});

test("Guests cannot add products to customer carts", async () => {
  const app = makeTestApp();

  const response = await request(app).post("/api/cart").send({
    productId: 3,
    goldColor: "Yellow Gold",
    ringSize: "7",
    quantity: 1,
  });

  assert.equal(response.status, 401);
});

test("Customer can add a ring with selected options", async () => {
  let productQuery;
  let savedQuery;

  const app = makeTestApp({
    findProduct: async (query) => {
      productQuery = query;
      return { id: 3, requiresSize: true };
    },
    saveCartItem: async (query) => {
      savedQuery = query;

      return {
        productId: 3,
        goldColor: "White Gold",
        ringSize: "8",
        quantity: 2,
      };
    },
  });

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 3,
      goldColor: "White Gold",
      ringSize: "8",
      quantity: 2,
    });

  assert.equal(response.status, 200);

  assert.deepEqual(productQuery.where, {
    id: 3,
    deletedAt: null,
  });

  assert.deepEqual(savedQuery.create, {
    userId: 21,
    productId: 3,
    goldColor: "White Gold",
    ringSize: "8",
    quantity: 2,
  });

  assert.deepEqual(savedQuery.where.userId_productId_goldColor_ringSize, {
    userId: 21,
    productId: 3,
    goldColor: "White Gold",
    ringSize: "8",
  });

  assert.deepEqual(savedQuery.update, {
    quantity: {
      increment: 2,
    },
  });

  assert.equal(response.body.item.quantity, 2);
});

test("Archived or missing products cannot be added", async () => {
  let saved = false;

  const app = makeTestApp({
    findProduct: async () => null,
    saveCartItem: async () => {
      saved = true;
    },
  });

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
    });

  assert.equal(response.status, 404);
  assert.equal(saved, false);
});

test("Cart rejects invalid product options and quantities", async () => {
  const app = makeTestApp();

  const validItem = {
    productId: 3,
    goldColor: "Yellow Gold",
    ringSize: "7",
    quantity: 1,
  };

  const invalidItems = [
    { ...validItem, productId: -1 },
    { ...validItem, goldColor: "18K Gold" },
    { ...validItem, ringSize: "7.1" },
    { ...validItem, quantity: 0 },
    { ...validItem, quantity: 21 },
    { ...validItem, userId: 999 },
  ];

  for (const item of invalidItems) {
    const response = await request(app)
      .post("/api/cart")
      .set("Cookie", makeCustomerCookie())
      .send(item);

    assert.equal(
      response.status,
      400,
      `Invalid item was accepted: ${JSON.stringify(item)}`,
    );
  }
});

test("Products without sizes use an empty ring size", async () => {
  const app = makeTestApp({
    findProduct: async () => ({
      id: 9,
      requiresSize: false,
    }),
  });

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 9,
      goldColor: "Rose Gold",
      ringSize: "",
      quantity: 1,
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.item.ringSize, "");

  const invalidResponse = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 9,
      goldColor: "Rose Gold",
      ringSize: "7",
    });

  assert.equal(invalidResponse.status, 400);
});

test("Cart additions reject untrusted browser origins", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .set("Origin", "https://untrusted.example")
    .send({
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
    });

  assert.equal(response.status, 403);
});

test("Cart database failures return a safe error", async () => {
  const app = makeTestApp({
    saveCartItem: async () => {
      throw new Error("Simulated database failure");
    },
  });

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
    });

  assert.equal(response.status, 500);
  assert.deepEqual(response.body, {
    error: "Could not add product to cart",
  });
});

test("Customer can update their own cart item quantity", async () => {
  let updateQuery;

  const app = makeTestApp({
    updateCartItem: async (query) => {
      updateQuery = query;
      return { count: 1 };
    },
  });

  const response = await request(app)
    .patch("/api/cart/41")
    .set("Cookie", makeCustomerCookie())
    .send({ quantity: 3 });

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    itemId: 41,
    quantity: 3,
  });

  assert.deepEqual(updateQuery.where, {
    id: 41,
    userId: 21,
  });

  assert.deepEqual(updateQuery.data, {
    quantity: 3,
  });
});

test("Cart quantity updates reject invalid requests", async () => {
  const app = makeTestApp();

  const invalidRequests = [
    { path: "/api/cart/41", body: { quantity: 0 } },
    { path: "/api/cart/41", body: { quantity: 21 } },
    { path: "/api/cart/41", body: { quantity: 1.5 } },
    { path: "/api/cart/41", body: { quantity: "3" } },
    { path: "/api/cart/41", body: { quantity: 2, userId: 999 } },
    { path: "/api/cart/0", body: { quantity: 2 } },
    { path: "/api/cart/invalid", body: { quantity: 2 } },
  ];

  for (const { path, body } of invalidRequests) {
    const response = await request(app)
      .patch(path)
      .set("Cookie", makeCustomerCookie())
      .send(body);

    assert.equal(
      response.status,
      400,
      `Invalid request accepted: ${path} ${JSON.stringify(body)}`,
    );
  }
});

test("Customer cannot update a cart item they do not own", async () => {
  const app = makeTestApp({
    updateCartItem: async (query) => {
      assert.equal(query.where.userId, 21);
      return { count: 0 };
    },
  });

  const response = await request(app)
    .patch("/api/cart/999")
    .set("Cookie", makeCustomerCookie())
    .send({ quantity: 2 });

  assert.equal(response.status, 404);
});

test("Cart updates reject untrusted origins", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .patch("/api/cart/41")
    .set("Cookie", makeCustomerCookie())
    .set("Origin", "https://untrusted.example")
    .send({ quantity: 3 });

  assert.equal(response.status, 403);
});

test("Customer can remove their own cart item", async () => {
  let deleteQuery;

  const app = makeTestApp({
    deleteCartItem: async (query) => {
      deleteQuery = query;
      return { count: 1 };
    },
  });

  const response = await request(app)
    .delete("/api/cart/41")
    .set("Cookie", makeCustomerCookie());

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    itemId: 41,
    removed: true,
  });

  assert.deepEqual(deleteQuery.where, {
    id: 41,
    userId: 21,
  });
});

test("Customer cannot remove another customer's cart item", async () => {
  const app = makeTestApp({
    deleteCartItem: async (query) => {
      assert.equal(query.where.userId, 21);
      return { count: 0 };
    },
  });

  const response = await request(app)
    .delete("/api/cart/999")
    .set("Cookie", makeCustomerCookie());

  assert.equal(response.status, 404);
});

test("Cart removal rejects invalid IDs and untrusted origins", async () => {
  const app = makeTestApp();

  const invalidId = await request(app)
    .delete("/api/cart/invalid")
    .set("Cookie", makeCustomerCookie());

  assert.equal(invalidId.status, 400);

  const invalidOrigin = await request(app)
    .delete("/api/cart/41")
    .set("Cookie", makeCustomerCookie())
    .set("Origin", "https://untrusted.example");

  assert.equal(invalidOrigin.status, 403);
});

test("Guests cannot update or remove customer cart items", async () => {
  const app = makeTestApp();

  const updateResponse = await request(app)
    .patch("/api/cart/41")
    .send({ quantity: 2 });

  const deleteResponse = await request(app).delete("/api/cart/41");

  assert.equal(updateResponse.status, 401);
  assert.equal(deleteResponse.status, 401);
});

test("Cart rejects additions exceeding 20 pieces", async () => {
  const app = makeTestApp({
    saveCartItem: async () => {
      const error = new Error(
        'violates check constraint "CartItem_quantity_range_check"',
      );

      error.code = "P2004";
      error.meta = {
        database_error:
          'violates check constraint "CartItem_quantity_range_check"',
      };

      throw error;
    },
  });

  const response = await request(app)
    .post("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .send({
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
      quantity: 2,
    });

  assert.equal(response.status, 409);

  assert.deepEqual(response.body, {
    error: "You can add a maximum of 20 pieces of the same jewelry option.",
  });
});

test("Customer can clear only their own cart", async () => {
  let deleteQuery;

  const app = makeTestApp({
    deleteCartItem: async (query) => {
      deleteQuery = query;
      return { count: 2 };
    },
  });

  const response = await request(app)
    .delete("/api/cart")
    .set("Cookie", makeCustomerCookie());

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    removedCount: 2,
  });

  assert.deepEqual(deleteQuery.where, {
    userId: 21,
  });
});

test("Guests cannot clear customer carts", async () => {
  const app = makeTestApp();

  const response = await request(app).delete("/api/cart");

  assert.equal(response.status, 401);
});

test("Clearing a cart rejects untrusted origins", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .delete("/api/cart")
    .set("Cookie", makeCustomerCookie())
    .set("Origin", "https://untrusted.example");

  assert.equal(response.status, 403);
});

const TEST_MERGE_ID = "a1111111-1111-4111-8111-111111111111";

function makeMergeTestApp({
  initialQuantity = 1,
  unavailableProductIds = [],
} = {}) {
  const cart = new Map();
  const merges = new Map();

  function cartKey(userId, item) {
    return JSON.stringify([
      userId,
      item.productId,
      item.goldColor,
      item.ringSize,
    ]);
  }

  const ring = {
    productId: 3,
    goldColor: "Yellow Gold",
    ringSize: "7",
  };

  if (initialQuantity > 0) {
    cart.set(cartKey(21, ring), initialQuantity);
  }

  const database = {
    user: {
      findUnique: async ({ where }) =>
        where.id === 21
          ? {
              id: 21,
              email: "customer@example.com",
              role: "CUSTOMER",
            }
          : null,
    },

    cartMerge: {
      findUnique: async ({ where }) => {
        const { userId, mergeId } = where.userId_mergeId;
        const hash = merges.get(`${userId}:${mergeId}`);

        return hash ? { payloadHash: hash } : null;
      },
    },

    $transaction: async (callback) => {
      const nextCart = new Map(cart);
      const nextMerges = new Map(merges);

      const tx = {
        cartMerge: {
          create: async ({ data }) => {
            const key = `${data.userId}:${data.mergeId}`;

            if (nextMerges.has(key)) {
              const error = new Error("Duplicate merge ID");
              error.code = "P2002";
              throw error;
            }

            nextMerges.set(key, data.payloadHash);
          },
        },

        product: {
          findMany: async ({ where }) =>
            [
              { id: 3, requiresSize: true },
              { id: 4, requiresSize: false },
            ].filter(
              (product) =>
                where.id.in.includes(product.id) &&
                !unavailableProductIds.includes(product.id),
            ),
        },

        cartItem: {
          upsert: async ({ where, create, update }) => {
            const selection = where.userId_productId_goldColor_ringSize;

            const key = cartKey(selection.userId, selection);

            const quantity = nextCart.has(key)
              ? nextCart.get(key) + update.quantity.increment
              : create.quantity;

            if (quantity > 20) {
              const message =
                'violates check constraint "CartItem_quantity_range_check"';

              const error = new Error(message);
              error.code = "P2004";
              error.meta = { database_error: message };
              throw error;
            }

            nextCart.set(key, quantity);
          },
        },
      };

      const result = await callback(tx);

      // Commit only when the complete transaction succeeds.
      cart.clear();
      for (const [key, value] of nextCart) {
        cart.set(key, value);
      }

      merges.clear();
      for (const [key, value] of nextMerges) {
        merges.set(key, value);
      }

      return result;
    },
  };

  return {
    app: createApp(database),
    quantity: (item) => cart.get(cartKey(21, item)) ?? 0,
    mergeCount: () => merges.size,
  };
}

test("Guest cart merges once and retries do not add duplicates", async () => {
  const { app, quantity, mergeCount } = makeMergeTestApp();

  const items = [
    {
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
      quantity: 2,
    },
  ];

  const sendMerge = () =>
    request(app)
      .post("/api/cart/merge")
      .set("Cookie", makeCustomerCookie())
      .send({ mergeId: TEST_MERGE_ID, items });

  const first = await sendMerge();

  assert.equal(first.status, 200);
  assert.deepEqual(first.body, {
    merged: true,
    alreadyMerged: false,
  });

  assert.equal(quantity(items[0]), 3);
  assert.equal(mergeCount(), 1);

  const retry = await sendMerge();

  assert.equal(retry.status, 200);
  assert.deepEqual(retry.body, {
    merged: true,
    alreadyMerged: true,
  });

  assert.equal(quantity(items[0]), 3);
  assert.equal(mergeCount(), 1);

  // The same transfer ID cannot represent different contents.
  const changed = await request(app)
    .post("/api/cart/merge")
    .set("Cookie", makeCustomerCookie())
    .send({
      mergeId: TEST_MERGE_ID,
      items: [{ ...items[0], quantity: 4 }],
    });

  assert.equal(changed.status, 409);
  assert.equal(quantity(items[0]), 3);
});

test("Guest cart merge requires authentication and trusted origin", async () => {
  const { app, mergeCount } = makeMergeTestApp();

  const body = {
    mergeId: TEST_MERGE_ID,
    items: [
      {
        productId: 3,
        goldColor: "Yellow Gold",
        ringSize: "7",
        quantity: 2,
      },
    ],
  };

  const guest = await request(app).post("/api/cart/merge").send(body);

  assert.equal(guest.status, 401);

  const untrusted = await request(app)
    .post("/api/cart/merge")
    .set("Cookie", makeCustomerCookie())
    .set("Origin", "https://untrusted.example")
    .send(body);

  assert.equal(untrusted.status, 403);
  assert.equal(mergeCount(), 0);
});

test("Unavailable products reject the entire guest cart merge", async () => {
  const { app, quantity, mergeCount } = makeMergeTestApp({
    unavailableProductIds: [4],
  });

  const items = [
    {
      productId: 3,
      goldColor: "Yellow Gold",
      ringSize: "7",
      quantity: 2,
    },
    {
      productId: 4,
      goldColor: "White Gold",
      ringSize: "",
      quantity: 1,
    },
  ];

  const response = await request(app)
    .post("/api/cart/merge")
    .set("Cookie", makeCustomerCookie())
    .send({ mergeId: TEST_MERGE_ID, items });

  assert.equal(response.status, 409);

  // The existing customer cart remains unchanged.
  assert.equal(quantity(items[0]), 1);
  assert.equal(quantity(items[1]), 0);
  assert.equal(mergeCount(), 0);
});

test("Quantity conflict rolls back every cart merge change", async () => {
  const { app, quantity, mergeCount } = makeMergeTestApp({
    initialQuantity: 19,
  });

  const otherJewelry = {
    productId: 4,
    goldColor: "White Gold",
    ringSize: "",
    quantity: 1,
  };

  const ring = {
    productId: 3,
    goldColor: "Yellow Gold",
    ringSize: "7",
    quantity: 2,
  };

  const response = await request(app)
    .post("/api/cart/merge")
    .set("Cookie", makeCustomerCookie())
    .send({
      mergeId: TEST_MERGE_ID,
      items: [otherJewelry, ring],
    });

  assert.equal(response.status, 409);

  // Even the first item must be rolled back.
  assert.equal(quantity(otherJewelry), 0);
  assert.equal(quantity(ring), 19);
  assert.equal(mergeCount(), 0);
});
