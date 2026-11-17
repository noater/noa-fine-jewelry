
import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import bcrypt from "bcryptjs";
import { createApp } from "../app.js";

let server;
let baseUrl;
let users;

const previousSecret = process.env.ADMIN_JWT_SECRET;
const testPassword = "test-password-123";

before(async () => {
  // Test-only secret; never used for the real website.
  process.env.ADMIN_JWT_SECRET =
    "test-only-secret-for-admin-authentication-123456";

  const passwordHash = await bcrypt.hash(testPassword, 4);

  users = [
    {
      id: 1,
      email: "admin@example.test",
      passwordHash,
      role: "ADMIN",
    },
    {
      id: 2,
      email: "customer@example.test",
      passwordHash,
      role: "CUSTOMER",
    },
  ];

  const mockDatabase = {
    user: {
      async findUnique({ where }) {
        return (
          users.find(
            (user) =>
              user.id === where.id ||
              user.email === where.email
          ) ?? null
        );
      },
    },
  };

  server = createApp(mockDatabase).listen(0, "127.0.0.1");
  await once(server, "listening");

  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (previousSecret === undefined) {
    delete process.env.ADMIN_JWT_SECRET;
  } else {
    process.env.ADMIN_JWT_SECRET = previousSecret;
  }
});

async function login(email, password) {
  return fetch(`${baseUrl}/api/admin/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
}

test("Admin endpoint rejects requests without a session", async () => {
  const response = await fetch(`${baseUrl}/api/admin/me`);

  assert.equal(response.status, 401);
});

test("Admin login rejects an incorrect password", async () => {
  const response = await login(
    "admin@example.test",
    "wrong-password"
  );

  assert.equal(response.status, 401);
});

test("Customer cannot log in as administrator", async () => {
  const response = await login(
    "customer@example.test",
    testPassword
  );

  assert.equal(response.status, 401);
});

test("Administrator can log in and access protected endpoint", async () => {
  const response = await login(
    "admin@example.test",
    testPassword
  );

  assert.equal(response.status, 200);

  const cookie = response.headers.get("set-cookie");

  assert.ok(cookie);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);

  const sessionCookie = cookie.split(";")[0];

  const profileResponse = await fetch(
    `${baseUrl}/api/admin/me`,
    {
      headers: {
        Cookie: sessionCookie,
      },
    }
  );

  assert.equal(profileResponse.status, 200);

  const admin = await profileResponse.json();

  assert.equal(admin.email, "admin@example.test");
  assert.equal(admin.role, "ADMIN");
});
