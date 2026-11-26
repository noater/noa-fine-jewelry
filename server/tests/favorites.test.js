
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";

const TEST_SECRET =
  "noa-customer-test-secret-not-for-production-2026";

process.env.CUSTOMER_JWT_SECRET = TEST_SECRET;

function makeCustomerToken(id = 21) {
  return jwt.sign(
    { sub: String(id) },
    TEST_SECRET,
    {
      algorithm: "HS256",
      expiresIn: "1h",
      issuer: "noa-fine-jewelry",
      audience: "noa-customer",
    }
  );
}

function makeTestApp({
  user = {
    id: 21,
    email: "customer@example.com",
    role: "CUSTOMER",
  },
  findFavorites = async () => [],
  findProduct = async () => ({ id: 7 }),
  saveFavorite = async () => ({}),
  removeFavorites = async () => ({ count: 1 }),
} = {}) {
  return createApp({
    user: {
      findUnique: async () => user,
    },
    product: {
      findFirst: findProduct,
    },
    favorite: {
      findMany: findFavorites,
      upsert: saveFavorite,
      deleteMany: removeFavorites,
    },
  });
}

function customerCookie(id = 21) {
  return `customer_session=${makeCustomerToken(id)}`;
}

test("Favorites endpoints require authentication", async () => {
  const app = makeTestApp();

  const getResponse = await request(app)
    .get("/api/favorites");

  const postResponse = await request(app)
    .post("/api/favorites")
    .send({ productId: 7 });

  const deleteResponse = await request(app)
    .delete("/api/favorites/7");

  assert.equal(getResponse.status, 401);
  assert.equal(postResponse.status, 401);
  assert.equal(deleteResponse.status, 401);
});

test("Customers retrieve only their own active favorites", async () => {
  let query;

  const app = makeTestApp({
    findFavorites: async (options) => {
      query = options;

      return [
        { productId: 7 },
        { productId: 3 },
      ];
    },
  });

  const response = await request(app)
    .get("/api/favorites")
    .set("Cookie", customerCookie());

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    productIds: [7, 3],
  });

  assert.equal(query.where.userId, 21);
  assert.equal(query.where.product.is.deletedAt, null);
  assert.equal(response.headers["cache-control"], "no-store");
});

test("Administrator accounts cannot access customer favorites", async () => {
  const app = makeTestApp({
    user: {
      id: 1,
      email: "admin@example.com",
      role: "ADMIN",
    },
  });

  const response = await request(app)
    .get("/api/favorites")
    .set("Cookie", customerCookie(1));

  assert.equal(response.status, 401);
});

test("Customer can save an active product", async () => {
  let productQuery;
  let favoriteQuery;

  const app = makeTestApp({
    findProduct: async (options) => {
      productQuery = options;
      return { id: 7 };
    },

    saveFavorite: async (options) => {
      favoriteQuery = options;
      return {};
    },
  });

  const response = await request(app)
    .post("/api/favorites")
    .set("Cookie", customerCookie())
    .send({ productId: 7 });

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    productId: 7,
    favorited: true,
  });

  assert.deepEqual(productQuery.where, {
    id: 7,
    deletedAt: null,
  });

  assert.deepEqual(favoriteQuery.create, {
    userId: 21,
    productId: 7,
  });

  assert.deepEqual(
    favoriteQuery.where.userId_productId,
    {
      userId: 21,
      productId: 7,
    }
  );
});

test("Customer cannot favorite an archived product", async () => {
  let favoriteSaved = false;

  const app = makeTestApp({
    findProduct: async () => null,
    saveFavorite: async () => {
      favoriteSaved = true;
    },
  });

  const response = await request(app)
    .post("/api/favorites")
    .set("Cookie", customerCookie())
    .send({ productId: 7 });

  assert.equal(response.status, 404);
  assert.equal(favoriteSaved, false);
});

test("Customer cannot supply another user's ID", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .post("/api/favorites")
    .set("Cookie", customerCookie())
    .send({
      productId: 7,
      userId: 999,
    });

  assert.equal(response.status, 400);
});

test("Saving favorites rejects untrusted origins", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .post("/api/favorites")
    .set("Cookie", customerCookie())
    .set("Origin", "https://untrusted.example")
    .send({ productId: 7 });

  assert.equal(response.status, 403);
});

test("Customer can remove only their own favorite", async () => {
  let deletionQuery;

  const app = makeTestApp({
    removeFavorites: async (options) => {
      deletionQuery = options;
      return { count: 1 };
    },
  });

  const response = await request(app)
    .delete("/api/favorites/7")
    .set("Cookie", customerCookie());

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    productId: 7,
    favorited: false,
  });

  assert.deepEqual(deletionQuery.where, {
    userId: 21,
    productId: 7,
  });
});

test("Removing favorites rejects invalid product IDs", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .delete("/api/favorites/invalid")
    .set("Cookie", customerCookie());

  assert.equal(response.status, 400);
});

test("Removing favorites rejects untrusted origins", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .delete("/api/favorites/7")
    .set("Cookie", customerCookie())
    .set("Origin", "https://untrusted.example");

  assert.equal(response.status, 403);
});
