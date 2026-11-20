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
            (user) => user.id === where.id || user.email === where.email,
          ) ?? null
        );
      },
    },

    product: {
      async findMany() {
        return [
          {
            id: 101,
            name: "Test Gold Ring",
            images: [],
          },
        ];
      },

      async create({ data }) {
        return {
          id: 102,
          ...data,
        };
      },

      async update({ where, data }) {
        if (where.id !== 101) {
          const error = new Error("Product not found");
          error.code = "P2025";
          throw error;
        }

        return {
          id: where.id,
          ...data,
        };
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
  const response = await login("admin@example.test", "wrong-password");

  assert.equal(response.status, 401);
});

test("Customer cannot log in as administrator", async () => {
  const response = await login("customer@example.test", testPassword);

  assert.equal(response.status, 401);
});

test("Administrator can log in and access protected endpoint", async () => {
  const response = await login("admin@example.test", testPassword);

  assert.equal(response.status, 200);

  const cookie = response.headers.get("set-cookie");

  assert.ok(cookie);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);

  const sessionCookie = cookie.split(";")[0];

  const profileResponse = await fetch(`${baseUrl}/api/admin/me`, {
    headers: {
      Cookie: sessionCookie,
    },
  });

  assert.equal(profileResponse.status, 200);

  const admin = await profileResponse.json();

  assert.equal(admin.email, "admin@example.test");
  assert.equal(admin.role, "ADMIN");
});

test("Admin products endpoint rejects unauthenticated requests", async () => {
  const response = await fetch(`${baseUrl}/api/admin/products`);

  assert.equal(response.status, 401);
});

test("Administrator can retrieve products", async () => {
  const loginResponse = await login("admin@example.test", testPassword);

  assert.equal(loginResponse.status, 200);

  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];

  const response = await fetch(`${baseUrl}/api/admin/products`, {
    headers: {
      Cookie: cookie,
    },
  });

  assert.equal(response.status, 200);

  const products = await response.json();

  assert.equal(products.length, 1);
  assert.equal(products[0].name, "Test Gold Ring");
});

const validProduct = {
  name: "Test Silver Pendant",
  price: 350,
  requiresSize: false,
  category: "Necklaces",
  image: "/images/test-pendant.jpeg",
  description: "A handmade silver pendant.",
};

test("Unauthenticated users cannot create products", async () => {
  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(validProduct),
  });

  assert.equal(response.status, 401);
});

test("Admin product creation rejects invalid prices", async () => {
  const loginResponse = await login("admin@example.test", testPassword);

  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];

  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({
      ...validProduct,
      price: -100,
    }),
  });

  assert.equal(response.status, 400);
});

test("Admin product creation rejects untrusted origins", async () => {
  const loginResponse = await login("admin@example.test", testPassword);

  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];

  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: "https://untrusted.example",
    },
    body: JSON.stringify(validProduct),
  });

  assert.equal(response.status, 403);
});

test("Administrator can create a valid product", async () => {
  const loginResponse = await login("admin@example.test", testPassword);

  assert.equal(loginResponse.status, 200);

  const cookie = loginResponse.headers.get("set-cookie").split(";")[0];

  const response = await fetch(`${baseUrl}/api/admin/products`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(validProduct),
  });

  assert.equal(response.status, 201);

  const createdProduct = await response.json();

  assert.equal(createdProduct.id, 102);
  assert.equal(createdProduct.name, "Test Silver Pendant");
  assert.equal(createdProduct.price, 350);
  assert.equal(createdProduct.category, "Necklaces");
});

async function getAdminCookie() {
  const response = await login("admin@example.test", testPassword);

  assert.equal(response.status, 200);

  return response.headers.get("set-cookie").split(";")[0];
}

test("Unauthenticated users cannot update products", async () => {
  const response = await fetch(`${baseUrl}/api/admin/products/101`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(validProduct),
  });

  assert.equal(response.status, 401);
});

test("Product updates reject invalid information", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/101`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({
      ...validProduct,
      price: -50,
    }),
  });

  assert.equal(response.status, 400);
});

test("Updating a missing product returns 404", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/999`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify(validProduct),
  });

  assert.equal(response.status, 404);
});

test("Administrator can update an existing product", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/101`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({
      ...validProduct,
      name: "Updated Gold Pendant",
      price: 475,
    }),
  });

  assert.equal(response.status, 200);

  const updatedProduct = await response.json();

  assert.equal(updatedProduct.id, 101);
  assert.equal(updatedProduct.name, "Updated Gold Pendant");
  assert.equal(updatedProduct.price, 475);
});
test("Admin login blocks excessive failed attempts", async () => {
  // Create a separate application with its own rate limiter.
  const testDatabase = {
    user: {
      async findUnique() {
        return null;
      },
    },
  };

  const limiterServer = createApp(testDatabase).listen(0, "127.0.0.1");

  try {
    await once(limiterServer, "listening");

    const url = `http://127.0.0.1:${limiterServer.address().port}/api/admin/login`;

    const attemptLogin = () =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: "unknown@example.test",
          password: "incorrect-password",
        }),
      });

    // The first 10 failed attempts are rejected as invalid.
    for (let attempt = 1; attempt <= 10; attempt++) {
      const response = await attemptLogin();
      assert.equal(response.status, 401);
    }

    // The next attempt must be blocked by the rate limiter.
    const blockedResponse = await attemptLogin();

    assert.equal(blockedResponse.status, 429);

    const result = await blockedResponse.json();

    assert.match(result.error, /too many login attempts/i);
  } finally {
    await new Promise((resolve) => limiterServer.close(resolve));
  }
});

test("Unauthenticated users cannot archive products", async () => {
  const response = await fetch(`${baseUrl}/api/admin/products/101/archive`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ archived: true }),
  });

  assert.equal(response.status, 401);
});

test("Archive endpoint rejects invalid requests", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/101/archive`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({ archived: "yes" }),
  });

  assert.equal(response.status, 400);
});

test("Administrator can archive a product", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/101/archive`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({ archived: true }),
  });

  assert.equal(response.status, 200);

  const product = await response.json();

  assert.equal(product.id, 101);
  assert.ok(Number.isFinite(Date.parse(product.deletedAt)));
});

test("Administrator can restore an archived product", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/101/archive`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({ archived: false }),
  });

  assert.equal(response.status, 200);

  const product = await response.json();

  assert.equal(product.id, 101);
  assert.equal(product.deletedAt, null);
});

test("Archiving a missing product returns 404", async () => {
  const cookie = await getAdminCookie();

  const response = await fetch(`${baseUrl}/api/admin/products/999/archive`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({ archived: true }),
  });

  assert.equal(response.status, 404);
});

test("Unauthenticated users cannot upload images", async () => {
  const formData = new FormData();

  const response = await fetch(`${baseUrl}/api/admin/images/upload`, {
    method: "POST",
    body: formData,
  });

  assert.equal(response.status, 401);
});

test("Image upload requires a selected file", async () => {
  const cookie = await getAdminCookie();

  const formData = new FormData();

  const response = await fetch(`${baseUrl}/api/admin/images/upload`, {
    method: "POST",
    headers: {
      Cookie: cookie,
    },
    body: formData,
  });

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.match(result.error, /select an image/i);
});

test("Image upload rejects fake image files", async () => {
  const cookie = await getAdminCookie();

  const formData = new FormData();

  const fakeImage = new Blob(["This is not a real JPEG image file."], {
    type: "image/jpeg",
  });

  formData.append("image", fakeImage, "fake.jpg");

  const response = await fetch(`${baseUrl}/api/admin/images/upload`, {
    method: "POST",
    headers: {
      Cookie: cookie,
    },
    body: formData,
  });

  assert.equal(response.status, 400);

  const result = await response.json();

  assert.equal(result.error, "Invalid image file");
});
