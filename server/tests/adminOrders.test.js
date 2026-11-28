import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import { createApp } from "../app.js";

const TEST_SECRET = "noa-admin-orders-test-secret-not-for-production-2026";

process.env.ADMIN_JWT_SECRET = TEST_SECRET;

function adminCookie(id = 1) {
  const token = jwt.sign({ sub: String(id) }, TEST_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
    issuer: "noa-fine-jewelry",
    audience: "noa-admin",
  });

  return `admin_session=${token}`;
}

function makeTestApp(
  findOrders = async () => [],
  updateOrder = async () => ({ id: 3, status: "PROCESSING" }),
) {
  return createApp({
    user: {
      findUnique: async ({ where }) => ({
        id: where.id,
        email: "admin@example.com",
        role: "ADMIN",
      }),
    },
    order: {
      findMany: findOrders,
      update: updateOrder,
    },
  });
}

test("Guests cannot retrieve administrator orders", async () => {
  const app = makeTestApp();

  const response = await request(app).get("/api/admin/orders");

  assert.equal(response.status, 401);
});

test("Administrator retrieves Received orders by default", async () => {
  let receivedQuery;

  const app = makeTestApp(async (query) => {
    receivedQuery = query;

    return [
      {
        id: 3,
        customerName: "Test Customer",
        status: "NEW",
        totalAmount: 2400,
        currency: "USD",
        items: [],
      },
    ];
  });

  const response = await request(app)
    .get("/api/admin/orders")
    .set("Cookie", adminCookie());

  assert.equal(response.status, 200);
  assert.equal(response.body.orders.length, 1);
  assert.equal(response.body.orders[0].id, 3);

  assert.deepEqual(receivedQuery.where, {
    status: "NEW",
  });

  assert.equal(receivedQuery.take, 21);
  assert.equal(receivedQuery.skip, 0);

  assert.equal(response.headers["cache-control"], "no-store");
});

test("Administrator can filter orders by status", async () => {
  const filters = [
    ["ALL", {}],
    ["PROCESSING", { status: "PROCESSING" }],
    ["COMPLETED", { status: "COMPLETED" }],
    ["CANCELLED", { status: "CANCELLED" }],
  ];

  for (const [status, expectedWhere] of filters) {
    let receivedQuery;

    const app = makeTestApp(async (query) => {
      receivedQuery = query;
      return [];
    });

    const response = await request(app)
      .get(`/api/admin/orders?status=${status}`)
      .set("Cookie", adminCookie());

    assert.equal(response.status, 200);
    assert.deepEqual(receivedQuery.where, expectedWhere);
    assert.deepEqual(response.body.orders, []);
  }
});

test("Admin orders reject invalid filters", async () => {
  const app = makeTestApp(async () => {
    assert.fail("Invalid filters must not query the database");
  });

  const response = await request(app)
    .get("/api/admin/orders?status=INVALID")
    .set("Cookie", adminCookie());

  assert.equal(response.status, 400);
});

test("Guests cannot update order statuses", async () => {
  const app = makeTestApp();

  const response = await request(app)
    .patch("/api/admin/orders/3/status")
    .send({ status: "PROCESSING" });

  assert.equal(response.status, 401);
});

test("Administrator can update an order status", async () => {
  let receivedQuery;

  const app = makeTestApp(
    async () => [],
    async (query) => {
      receivedQuery = query;

      return {
        id: 3,
        status: query.data.status,
      };
    },
  );

  const response = await request(app)
    .patch("/api/admin/orders/3/status")
    .set("Cookie", adminCookie())
    .send({ status: "PROCESSING" });

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    orderId: 3,
    status: "PROCESSING",
  });

  assert.deepEqual(receivedQuery.where, { id: 3 });
  assert.deepEqual(receivedQuery.data, {
    status: "PROCESSING",
  });

  assert.equal(response.headers["cache-control"], "no-store");
});

test("Order status updates reject invalid information", async () => {
  const app = makeTestApp(
    async () => [],
    async () => {
      assert.fail("Invalid updates must not reach the database");
    },
  );

  const invalidStatus = await request(app)
    .patch("/api/admin/orders/3/status")
    .set("Cookie", adminCookie())
    .send({ status: "SHIPPED" });

  assert.equal(invalidStatus.status, 400);

  const extraField = await request(app)
    .patch("/api/admin/orders/3/status")
    .set("Cookie", adminCookie())
    .send({
      status: "COMPLETED",
      totalAmount: 1,
    });

  assert.equal(extraField.status, 400);

  const invalidId = await request(app)
    .patch("/api/admin/orders/invalid/status")
    .set("Cookie", adminCookie())
    .send({ status: "COMPLETED" });

  assert.equal(invalidId.status, 400);
});

test("Order status updates reject untrusted origins", async () => {
  const app = makeTestApp(
    async () => [],
    async () => {
      assert.fail("Untrusted requests must not update orders");
    },
  );

  const response = await request(app)
    .patch("/api/admin/orders/3/status")
    .set("Cookie", adminCookie())
    .set("Origin", "https://untrusted.example")
    .send({ status: "CANCELLED" });

  assert.equal(response.status, 403);
});

test("Updating a nonexistent order returns 404", async () => {
  const app = makeTestApp(
    async () => [],
    async () => {
      const error = new Error("Order not found");
      error.code = "P2025";
      throw error;
    },
  );

  const response = await request(app)
    .patch("/api/admin/orders/999/status")
    .set("Cookie", adminCookie())
    .send({ status: "PROCESSING" });

  assert.equal(response.status, 404);

  assert.deepEqual(response.body, {
    error: "Order not found",
  });
});
