import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import bcrypt from "bcryptjs";
import { createApp } from "../app.js";
import jwt from "jsonwebtoken";

const TEST_JWT_SECRET = "noa-customer-test-secret-not-for-production-2026";

process.env.CUSTOMER_JWT_SECRET = TEST_JWT_SECRET;
process.env.ADMIN_JWT_SECRET = "noa-admin-test-secret-not-for-production-2026";

function makeCustomerTestToken(userId, options = {}) {
  return jwt.sign({ sub: String(userId) }, TEST_JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "1h",
    issuer: "noa-fine-jewelry",
    audience: "noa-customer",
    ...options,
  });
}

function createTestApp(createUser, findUser = async () => null) {
  const database = {
    user: {
      create: createUser,
      findUnique: findUser,
    },
  };

  return createApp(database);
}
test("Customer registration securely creates a CUSTOMER account", async () => {
  let savedData;

  const app = createTestApp(async ({ data }) => {
    savedData = data;

    return {
      id: 10,
      email: data.email,
      role: data.role,
    };
  });

  const password = "MySecurePassword2026!";

  const response = await request(app).post("/api/auth/register").send({
    email: "  CUSTOMER@Example.com  ",
    password,
  });

  assert.equal(response.status, 201);

  assert.deepEqual(response.body.user, {
    id: 10,
    email: "customer@example.com",
    role: "CUSTOMER",
  });

  assert.equal(savedData.role, "CUSTOMER");
  assert.notEqual(savedData.passwordHash, password);
  assert.equal(await bcrypt.compare(password, savedData.passwordHash), true);

  assert.equal("passwordHash" in response.body.user, false);
});

test("Registration cannot assign the ADMIN role", async () => {
  let databaseCalled = false;

  const app = createTestApp(async () => {
    databaseCalled = true;
  });

  const response = await request(app).post("/api/auth/register").send({
    email: "customer@example.com",
    password: "MySecurePassword2026!",
    role: "ADMIN",
  });

  assert.equal(response.status, 400);
  assert.equal(databaseCalled, false);
});

test("Registration rejects duplicate email addresses", async () => {
  const app = createTestApp(async () => {
    const error = new Error("Unique constraint failed");
    error.code = "P2002";
    throw error;
  });

  const response = await request(app).post("/api/auth/register").send({
    email: "existing@example.com",
    password: "MySecurePassword2026!",
  });

  assert.equal(response.status, 409);
});

test("Registration rejects passwords that are too short", async () => {
  let databaseCalled = false;

  const app = createTestApp(async () => {
    databaseCalled = true;
  });

  const response = await request(app).post("/api/auth/register").send({
    email: "customer@example.com",
    password: "12345",
  });

  assert.equal(response.status, 400);
  assert.equal(databaseCalled, false);
});

test("Registration rejects requests from untrusted origins", async () => {
  let databaseCalled = false;

  const app = createTestApp(async () => {
    databaseCalled = true;
  });

  const response = await request(app)
    .post("/api/auth/register")
    .set("Origin", "https://untrusted.example")
    .send({
      email: "customer@example.com",
      password: "MySecurePassword2026!",
    });

  assert.equal(response.status, 403);
  assert.equal(databaseCalled, false);
});

test("Customer can log in using a secure HttpOnly cookie", async () => {
  const password = "MySecurePassword2026!";
  const passwordHash = await bcrypt.hash(password, 12);

  const app = createTestApp(
    async () => null,
    async ({ where }) => {
      assert.equal(where.email, "customer@example.com");

      return {
        id: 21,
        email: "customer@example.com",
        role: "CUSTOMER",
        passwordHash,
      };
    },
  );

  const response = await request(app).post("/api/auth/login").send({
    email: "  CUSTOMER@Example.com  ",
    password,
  });

  assert.equal(response.status, 200);

  assert.deepEqual(response.body.user, {
    id: 21,
    email: "customer@example.com",
    role: "CUSTOMER",
  });

  const cookie = response.headers["set-cookie"]?.find((value) =>
    value.startsWith("customer_session="),
  );

  assert.ok(cookie, "Customer session cookie should exist");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/api/);

  const token = cookie.match(/^customer_session=([^;]+)/)?.[1];

  assert.ok(token);

  const payload = jwt.verify(token, TEST_JWT_SECRET, {
    algorithms: ["HS256"],
    issuer: "noa-fine-jewelry",
    audience: "noa-customer",
  });

  assert.equal(payload.sub, "21");
});

test("Customer login rejects an incorrect password", async () => {
  const passwordHash = await bcrypt.hash("CorrectPassword2026!", 12);

  const app = createTestApp(
    async () => null,
    async () => ({
      id: 21,
      email: "customer@example.com",
      role: "CUSTOMER",
      passwordHash,
    }),
  );

  const response = await request(app).post("/api/auth/login").send({
    email: "customer@example.com",
    password: "WrongPassword2026!",
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.error, "Invalid email or password");
  assert.equal(response.headers["set-cookie"], undefined);
});

test("Unknown customers cannot log in", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const response = await request(app).post("/api/auth/login").send({
    email: "unknown@example.com",
    password: "SomePassword2026!",
  });

  assert.equal(response.status, 401);
  assert.equal(response.body.error, "Invalid email or password");
  assert.equal(response.headers["set-cookie"], undefined);
});

test("Administrators can use the shared shop login securely", async () => {
  const app = createTestApp(
    async () => null,
    async () => ({
      id: 1,
      email: "admin@example.com",
      role: "ADMIN",
      passwordHash: await bcrypt.hash("AdminPassword2026!", 12),
    }),
  );

  const response = await request(app).post("/api/auth/login").send({
    email: "admin@example.com",
    password: "AdminPassword2026!",
  });

  assert.equal(response.status, 200);
  assert.equal(response.body.user.role, "ADMIN");

  const cookies = response.headers["set-cookie"] || [];

  assert.ok(
    cookies.some((cookie) => cookie.startsWith("admin_session=")),
    "Administrator login should issue an admin session cookie",
  );

  const clearedCustomerCookie = cookies.find((cookie) =>
    cookie.startsWith("customer_session="),
  );

  assert.ok(
    clearedCustomerCookie,
    "Administrator login should clear the customer session",
  );

  const expiresValue = clearedCustomerCookie.match(
    /(?:^|;\s*)Expires=([^;]+)/i,
  )?.[1];

  assert.ok(
    expiresValue && Date.parse(expiresValue) < Date.now(),
    "Customer session cookie should have an expiration date in the past",
  );
});

test("Customer session returns the authenticated user", async () => {
  const app = createTestApp(
    async () => null,
    async ({ where }) => {
      assert.equal(where.id, 21);

      return {
        id: 21,
        email: "customer@example.com",
        role: "CUSTOMER",
      };
    },
  );

  const token = makeCustomerTestToken(21);

  const response = await request(app)
    .get("/api/auth/me")
    .set("Cookie", `customer_session=${token}`);

  assert.equal(response.status, 200);

  assert.deepEqual(response.body, {
    user: {
      id: 21,
      email: "customer@example.com",
      role: "CUSTOMER",
    },
  });
});

test("Customer session rejects missing cookies", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const response = await request(app).get("/api/auth/me");

  assert.equal(response.status, 401);
});

test("Customer session rejects expired tokens", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const expiredToken = makeCustomerTestToken(21, {
    expiresIn: "-1s",
  });

  const response = await request(app)
    .get("/api/auth/me")
    .set("Cookie", `customer_session=${expiredToken}`);

  assert.equal(response.status, 401);
});

test("Customer session rejects tampered tokens", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const token = makeCustomerTestToken(21);
  const tamperedToken = `${token.slice(0, -5)}xxxxx`;

  const response = await request(app)
    .get("/api/auth/me")
    .set("Cookie", `customer_session=${tamperedToken}`);

  assert.equal(response.status, 401);
});

test("Customer session rejects deleted accounts", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const token = makeCustomerTestToken(21);

  const response = await request(app)
    .get("/api/auth/me")
    .set("Cookie", `customer_session=${token}`);

  assert.equal(response.status, 401);
});

test("Customer session rejects accounts without CUSTOMER role", async () => {
  const app = createTestApp(
    async () => null,
    async () => ({
      id: 21,
      email: "admin@example.com",
      role: "ADMIN",
    }),
  );

  const token = makeCustomerTestToken(21);

  const response = await request(app)
    .get("/api/auth/me")
    .set("Cookie", `customer_session=${token}`);

  assert.equal(response.status, 401);
});

test("Customer can log out and the browser session is cleared", async () => {
  const password = "MySecurePassword2026!";
  const passwordHash = await bcrypt.hash(password, 12);

  const customer = {
    id: 21,
    email: "customer@example.com",
    role: "CUSTOMER",
    passwordHash,
  };

  const app = createTestApp(
    async () => null,
    async () => customer,
  );

  // The agent remembers cookies like a browser.
  const agent = request.agent(app);

  // Step 1: Log in.
  const loginResponse = await agent.post("/api/auth/login").send({
    email: customer.email,
    password,
  });

  assert.equal(loginResponse.status, 200);

  // Step 2: Verify the customer is authenticated.
  const beforeLogout = await agent.get("/api/auth/me");

  assert.equal(beforeLogout.status, 200);
  assert.equal(beforeLogout.body.user.email, customer.email);

  // Step 3: Log out.
  const logoutResponse = await agent.post("/api/auth/logout").send({});

  assert.equal(logoutResponse.status, 200);
  assert.equal(logoutResponse.body.message, "Logged out successfully");

  const clearedCookie = logoutResponse.headers["set-cookie"]?.find((value) =>
    value.startsWith("customer_session="),
  );

  assert.ok(clearedCookie, "Logout must clear the session cookie");
  assert.match(clearedCookie, /Path=\/api/);
  assert.match(clearedCookie, /HttpOnly/);
  assert.match(clearedCookie, /SameSite=Strict/);
  assert.match(clearedCookie, /Expires=/);
  assert.equal(logoutResponse.headers["cache-control"], "no-store");

  // Step 4: The browser should no longer be authenticated.
  const afterLogout = await agent.get("/api/auth/me");

  assert.equal(afterLogout.status, 401);
});

test("Customer logout rejects untrusted browser origins", async () => {
  const app = createTestApp(
    async () => null,
    async () => null,
  );

  const response = await request(app)
    .post("/api/auth/logout")
    .set("Origin", "https://untrusted.example")
    .send({});

  assert.equal(response.status, 403);
  assert.equal(response.headers["set-cookie"], undefined);
});
