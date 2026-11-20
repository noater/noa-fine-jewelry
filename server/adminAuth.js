import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { logServerError } from "./logger.js";
import { rateLimit } from "express-rate-limit";
import { receiveJewelryImage, uploadJewelryImage } from "./imageUpload.js";

const COOKIE_NAME = "admin_session";
const SESSION_DURATION_MS = 60 * 60 * 1000;

const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/api/admin",
};

function getJwtSecret() {
  const secret = process.env.ADMIN_JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Admin authentication secret is not configured");
  }

  return secret;
}

export function createAdminRouter(database) {
  const router = Router();

  // Require JSON for requests that modify products.
  function requireJsonRequest(req, res, next) {
    if (!req.is("application/json")) {
      return res.status(415).json({
        error: "Content-Type must be application/json",
      });
    }

    next();
  }

  // Limit repeated admin login attempts.
  const adminLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: {
      error: "Too many login attempts. Please try again later.",
    },
  });

  // Verify administrator credentials.
  router.post("/login", adminLoginLimiter, async (req, res) => {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password ||
      email.length > 254 ||
      password.length > 200
    ) {
      return res.status(400).json({
        error: "Valid email and password are required",
      });
    }

    try {
      const secret = getJwtSecret();

      const admin = await database.user.findUnique({
        where: { email: email.trim().toLowerCase() },
      });

      const validPassword =
        admin?.role === "ADMIN" &&
        (await bcrypt.compare(password, admin.passwordHash));

      if (!validPassword) {
        return res.status(401).json({
          error: "Invalid email or password",
        });
      }

      const token = jwt.sign({ sub: String(admin.id) }, secret, {
        algorithm: "HS256",
        expiresIn: "1h",
        issuer: "noa-fine-jewelry",
        audience: "noa-admin",
      });

      res.cookie(COOKIE_NAME, token, {
        ...COOKIE_OPTIONS,
        maxAge: SESSION_DURATION_MS,
      });

      return res.json({
        id: admin.id,
        email: admin.email,
        role: admin.role,
      });
    } catch (error) {
      logServerError("POST /api/admin/login failed", error);

      return res.status(500).json({
        error: "Admin login is temporarily unavailable",
      });
    }
  });

  // Require a valid session and an administrator in the database.
  async function requireAdmin(req, res, next) {
    const token = req.cookies?.[COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    let payload;

    try {
      payload = jwt.verify(token, getJwtSecret(), {
        algorithms: ["HS256"],
        issuer: "noa-fine-jewelry",
        audience: "noa-admin",
      });
    } catch {
      return res.status(401).json({
        error: "Invalid or expired session",
      });
    }

    if (typeof payload !== "object" || !/^[1-9]\d*$/.test(payload.sub ?? "")) {
      return res.status(401).json({
        error: "Invalid session",
      });
    }

    try {
      const admin = await database.user.findUnique({
        where: { id: Number(payload.sub) },
      });

      if (!admin || admin.role !== "ADMIN") {
        return res.status(403).json({
          error: "Administrator access required",
        });
      }

      req.admin = {
        id: admin.id,
        email: admin.email,
        role: admin.role,
      };

      next();
    } catch (error) {
      logServerError("Admin session verification failed", error);

      return res.status(500).json({
        error: "Could not verify administrator",
      });
    }
  }

  // Check the currently authenticated administrator.
  router.get("/me", requireAdmin, (req, res) => {
    res.json(req.admin);
  });
  // Retrieve products for the admin dashboard.
  router.get("/products", requireAdmin, async (req, res) => {
    try {
      const products = await database.product.findMany({
        orderBy: { id: "asc" },
        include: {
          images: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          },
        },
      });

      res.json(products);
    } catch (error) {
      logServerError("GET /api/admin/products failed", error);

      res.status(500).json({
        error: "Could not load admin products",
      });
    }
  });

  // Create a new jewelry product (administrators only).
  router.post(
    "/products",
    requireAdmin,
    requireJsonRequest,
    async (req, res) => {
      const product = req.body;

      // Reject requests from unexpected browser origins.
      const origin = req.get("origin");
      const frontendOrigin =
        process.env.FRONTEND_URL || "http://localhost:5173";
      const serverOrigin = `${req.protocol}://${req.get("host")}`;

      if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
        return res.status(403).json({
          error: "Request origin not allowed",
        });
      }

      if (!product || typeof product !== "object" || Array.isArray(product)) {
        return res.status(400).json({
          error: "Invalid product data",
        });
      }

      const allowedFields = [
        "name",
        "price",
        "requiresSize",
        "category",
        "image",
        "description",
      ];

      const hasUnexpectedFields = Object.keys(product).some(
        (field) => !allowedFields.includes(field),
      );

      const validText = (value, maxLength) =>
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength;

      if (
        hasUnexpectedFields ||
        !validText(product.name, 120) ||
        !Number.isSafeInteger(product.price) ||
        product.price <= 0 ||
        product.price > 100000000 ||
        typeof product.requiresSize !== "boolean" ||
        !validText(product.category, 80) ||
        !validText(product.image, 500) ||
        !validText(product.description, 5000)
      ) {
        return res.status(400).json({
          error: "Invalid product fields",
        });
      }

      try {
        const createdProduct = await database.product.create({
          data: {
            name: product.name.trim(),
            price: product.price,
            requiresSize: product.requiresSize,
            category: product.category.trim(),
            image: product.image.trim(),
            description: product.description.trim(),
          },
        });

        return res.status(201).json(createdProduct);
      } catch (error) {
        logServerError("POST /api/admin/products failed", error);

        return res.status(500).json({
          error: "Could not create product",
        });
      }
    },
  );

  // Update an existing jewelry product (administrators only).
  router.put(
    "/products/:id",
    requireAdmin,
    requireJsonRequest,
    async (req, res) => {
      const idText = req.params.id;
      const id = Number(idText);

      if (
        !/^[1-9]\d*$/.test(idText) ||
        !Number.isSafeInteger(id) ||
        id > 2147483647
      ) {
        return res.status(400).json({
          error: "Invalid product ID",
        });
      }

      // Reject requests from unexpected browser origins.
      const origin = req.get("origin");
      const frontendOrigin =
        process.env.FRONTEND_URL || "http://localhost:5173";
      const serverOrigin = `${req.protocol}://${req.get("host")}`;

      if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
        return res.status(403).json({
          error: "Request origin not allowed",
        });
      }

      const product = req.body;

      if (!product || typeof product !== "object" || Array.isArray(product)) {
        return res.status(400).json({
          error: "Invalid product data",
        });
      }

      const allowedFields = [
        "name",
        "price",
        "requiresSize",
        "category",
        "image",
        "description",
      ];

      const hasUnexpectedFields = Object.keys(product).some(
        (field) => !allowedFields.includes(field),
      );

      const validText = (value, maxLength) =>
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().length <= maxLength;

      if (
        hasUnexpectedFields ||
        !validText(product.name, 120) ||
        !Number.isSafeInteger(product.price) ||
        product.price <= 0 ||
        product.price > 100000000 ||
        typeof product.requiresSize !== "boolean" ||
        !validText(product.category, 80) ||
        !validText(product.image, 500) ||
        !validText(product.description, 5000)
      ) {
        return res.status(400).json({
          error: "Invalid product fields",
        });
      }

      try {
        const updatedProduct = await database.product.update({
          where: { id },
          data: {
            name: product.name.trim(),
            price: product.price,
            requiresSize: product.requiresSize,
            category: product.category.trim(),
            image: product.image.trim(),
            description: product.description.trim(),
          },
        });

        return res.json(updatedProduct);
      } catch (error) {
        if (error.code === "P2025") {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        logServerError("PUT /api/admin/products failed", error);

        return res.status(500).json({
          error: "Could not update product",
        });
      }
    },
  );

  // Archive or restore a jewelry product.
  router.patch(
    "/products/:id/archive",
    requireAdmin,
    requireJsonRequest,
    async (req, res) => {
      const idText = req.params.id;
      const id = Number(idText);

      if (
        !/^[1-9]\d*$/.test(idText) ||
        !Number.isSafeInteger(id) ||
        id > 2147483647
      ) {
        return res.status(400).json({
          error: "Invalid product ID",
        });
      }

      // Reject requests from untrusted browser origins.
      const origin = req.get("origin");
      const frontendOrigin =
        process.env.FRONTEND_URL || "http://localhost:5173";
      const serverOrigin = `${req.protocol}://${req.get("host")}`;

      if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
        return res.status(403).json({
          error: "Request origin not allowed",
        });
      }

      // Accept only an explicit archive/restore instruction.
      const body = req.body;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        typeof body.archived !== "boolean"
      ) {
        return res.status(400).json({
          error: "Invalid archive request",
        });
      }

      try {
        const updatedProduct = await database.product.update({
          where: { id },
          data: {
            deletedAt: body.archived ? new Date() : null,
          },
        });

        return res.json(updatedProduct);
      } catch (error) {
        if (error.code === "P2025") {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        logServerError("PATCH /api/admin/products archive failed", error);

        return res.status(500).json({
          error: "Could not change product archive status",
        });
      }
    },
  );

  // Upload one jewelry photograph to Cloudinary.
  router.post(
    "/images/upload",
    requireAdmin,

    // Check the request before accepting a file.
    (req, res, next) => {
      const origin = req.get("origin");
      const frontendOrigin =
        process.env.FRONTEND_URL || "http://localhost:5173";
      const serverOrigin = `${req.protocol}://${req.get("host")}`;

      if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
        return res.status(403).json({
          error: "Request origin not allowed",
        });
      }

      if (!req.is("multipart/form-data")) {
        return res.status(415).json({
          error: "Image upload requires multipart form data",
        });
      }

      receiveJewelryImage(req, res, (error) => {
        if (error) {
          if (error.code === "LIMIT_FILE_SIZE") {
            return res.status(413).json({
              error: "Image must be 8 MB or smaller",
            });
          }

          return res.status(400).json({
            error: "Upload one JPG, PNG, or WebP image",
          });
        }

        next();
      });
    },

    async (req, res) => {
      if (!req.file) {
        return res.status(400).json({
          error: "Please select an image",
        });
      }

      try {
        const result = await uploadJewelryImage(req.file);

        return res.status(201).json(result);
      } catch (error) {
        if (error.message === "Invalid image file.") {
          return res.status(400).json({
            error: "Invalid image file",
          });
        }

        logServerError("POST /api/admin/images/upload failed", error);

        return res.status(502).json({
          error: "Could not upload image",
        });
      }
    },
  );

  // End the browser's admin session.
  router.post("/logout", (req, res) => {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
    res.json({ success: true });
  });

  return router;
}
