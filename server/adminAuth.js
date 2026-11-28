import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { logServerError } from "./logger.js";
import { rateLimit } from "express-rate-limit";
import { receiveJewelryImage, uploadJewelryImage } from "./imageUpload.js";

const DUMMY_ADMIN_PASSWORD_HASH =
  "$2b$12$05ddr8RMyaYhAmfrSLODmOW0HEoO220Q36/XeG.HBn0lyrzAlbYgG";

function isAllowedProductImage(value) {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > 500
  ) {
    return false;
  }

  const image = value.trim();

  // Allow existing images in our public/images folder.
  if (
    /^\/images\/[a-zA-Z0-9/_.%-]+$/.test(image) &&
    !image.includes("..") &&
    !image.includes("//") &&
    !/%2e|%2f|%5c/i.test(image)
  ) {
    return true;
  }

  // Allow secure images from our own Cloudinary account.
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

  if (!cloudName) return false;

  try {
    const url = new URL(image);

    return (
      url.protocol === "https:" &&
      url.hostname === "res.cloudinary.com" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname.startsWith(`/${cloudName}/image/upload/`)
    );
  } catch {
    return false;
  }
}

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
export function setAdminSessionCookie(res, adminId) {
  const token = jwt.sign({ sub: String(adminId) }, getJwtSecret(), {
    algorithm: "HS256",
    expiresIn: "1h",
    issuer: "noa-fine-jewelry",
    audience: "noa-admin",
  });

  res.cookie(COOKIE_NAME, token, {
    ...COOKIE_OPTIONS,
    maxAge: SESSION_DURATION_MS,
  });
}
export function clearAdminSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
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
      const admin = await database.user.findUnique({
        where: { email: email.trim().toLowerCase() },
      });

      const isAdmin = admin?.role === "ADMIN";

      const hashToCompare = isAdmin
        ? admin.passwordHash
        : DUMMY_ADMIN_PASSWORD_HASH;

      const passwordMatches = await bcrypt.compare(password, hashToCompare);

      const validPassword = isAdmin && passwordMatches;

      if (!validPassword) {
        return res.status(401).json({
          error: "Invalid email or password",
        });
      }

      setAdminSessionCookie(res, admin.id);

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

  // Retrieve orders for the administrator, filtered by status.
  router.get("/orders", requireAdmin, async (req, res) => {
    res.set("Cache-Control", "no-store");

    const allowedStatuses = [
      "ALL",
      "NEW",
      "PROCESSING",
      "COMPLETED",
      "CANCELLED",
    ];

    const status = req.query.status ?? "NEW";
    const page = req.query.page === undefined ? 1 : Number(req.query.page);

    if (
      !allowedStatuses.includes(status) ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      page > 10000
    ) {
      return res.status(400).json({
        error: "Invalid order filter",
      });
    }

    try {
      const pageSize = 20;

      const results = await database.order.findMany({
        where: status === "ALL" ? {} : { status },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize + 1,
        select: {
          id: true,
          userId: true,
          customerName: true,
          customerEmail: true,
          shippingAddress: true,
          shippingCity: true,
          shippingRegion: true,
          shippingPostalCode: true,
          shippingCountry: true,
          status: true,
          totalAmount: true,
          currency: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              productName: true,
              unitPrice: true,
              quantity: true,
              goldColor: true,
              ringSize: true,
            },
          },
        },
      });

      const hasMore = results.length > pageSize;

      return res.json({
        orders: results.slice(0, pageSize),
        page,
        hasMore,
      });
    } catch (error) {
      logServerError("GET /api/admin/orders failed", error);

      return res.status(500).json({
        error: "Could not load orders",
      });
    }
  });

  // Update an order's status (administrators only).
  router.patch(
    "/orders/:id/status",
    requireAdmin,
    requireJsonRequest,
    async (req, res) => {
      res.set("Cache-Control", "no-store");

      const idText = req.params.id;
      const orderId = Number(idText);

      const allowedStatuses = ["NEW", "PROCESSING", "COMPLETED", "CANCELLED"];

      // Validate the order ID.
      if (
        !/^[1-9]\d*$/.test(idText) ||
        !Number.isSafeInteger(orderId) ||
        orderId > 2147483647
      ) {
        return res.status(400).json({
          error: "Invalid order ID",
        });
      }

      // Only allow updating the order status.
      const body = req.body;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !allowedStatuses.includes(body.status)
      ) {
        return res.status(400).json({
          error: "Invalid order status",
        });
      }

      // Reject requests from untrusted websites.
      const origin = req.get("origin");
      const frontendOrigin =
        process.env.FRONTEND_URL || "http://localhost:5173";
      const serverOrigin = `${req.protocol}://${req.get("host")}`;

      if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
        return res.status(403).json({
          error: "Request origin not allowed",
        });
      }

      try {
        const order = await database.order.update({
          where: { id: orderId },
          data: { status: body.status },
          select: {
            id: true,
            status: true,
          },
        });

        return res.json({
          orderId: order.id,
          status: order.status,
        });
      } catch (error) {
        if (error.code === "P2025") {
          return res.status(404).json({
            error: "Order not found",
          });
        }

        logServerError("PATCH /api/admin/orders/:id/status failed", error);

        return res.status(500).json({
          error: "Could not update order status",
        });
      }
    },
  );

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
        !isAllowedProductImage(product.image) ||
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

            // Also register the primary photograph in the gallery.
            images: {
              create: {
                imagePath: product.image.trim(),
                altText: product.name.trim(),
                sortOrder: 0,
              },
            },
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
        !isAllowedProductImage(product.image) ||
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

  // Add an uploaded photograph to a product gallery.
  router.post(
    "/products/:id/images",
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

      const body = req.body;
      const imageUrl = body?.imageUrl;
      const altText = body?.altText;

      // Accept only images hosted in our Cloudinary account.
      let parsedUrl;

      try {
        parsedUrl = new URL(imageUrl);
      } catch {
        return res.status(400).json({
          error: "Invalid image URL",
        });
      }

      const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

      if (
        typeof imageUrl !== "string" ||
        imageUrl.length > 500 ||
        parsedUrl.protocol !== "https:" ||
        parsedUrl.hostname !== "res.cloudinary.com" ||
        !cloudName ||
        !parsedUrl.pathname.startsWith(`/${cloudName}/image/upload/`)
      ) {
        return res.status(400).json({
          error: "Invalid Cloudinary image URL",
        });
      }

      if (
        altText !== undefined &&
        (typeof altText !== "string" || altText.trim().length > 160)
      ) {
        return res.status(400).json({
          error: "Invalid image description",
        });
      }

      try {
        const product = await database.product.findUnique({
          where: { id },
          include: {
            images: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            },
          },
        });

        if (!product) {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        const existingImages = product.images;

        // The legacy primary image also counts toward the limit.
        const totalImages = Math.max(existingImages.length, 1);

        if (totalImages >= 10) {
          return res.status(400).json({
            error: "Maximum 10 photographs per product",
          });
        }

        if (
          imageUrl === product.image ||
          existingImages.some((image) => image.imagePath === imageUrl)
        ) {
          return res.status(409).json({
            error: "Photograph already belongs to product",
          });
        }

        // Preserve the original primary image for products
        // created before gallery management was introduced.
        const newImages = [];

        if (existingImages.length === 0) {
          newImages.push({
            imagePath: product.image,
            altText: product.name,
            sortOrder: 0,
          });
        }

        const nextOrder =
          existingImages.length === 0
            ? 1
            : Math.max(...existingImages.map((image) => image.sortOrder)) + 1;

        newImages.push({
          imagePath: imageUrl,
          altText: altText?.trim() || product.name,
          sortOrder: nextOrder,
        });

        const updatedProduct = await database.product.update({
          where: { id },
          data: {
            images: {
              create: newImages,
            },
          },
          include: {
            images: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            },
          },
        });

        return res.status(201).json(updatedProduct);
      } catch (error) {
        logServerError("POST /api/admin/products images failed", error);

        return res.status(500).json({
          error: "Could not add product photograph",
        });
      }
    },
  );

  // Reorder gallery photographs.
  // The first photograph becomes the primary product image.
  router.put(
    "/products/:id/images/order",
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

      const body = req.body;
      const imageIds = body?.imageIds;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !Array.isArray(imageIds) ||
        imageIds.length < 1 ||
        imageIds.length > 10 ||
        !imageIds.every(
          (imageId) =>
            Number.isSafeInteger(imageId) &&
            imageId > 0 &&
            imageId <= 2147483647,
        ) ||
        new Set(imageIds).size !== imageIds.length
      ) {
        return res.status(400).json({
          error: "Invalid photograph order",
        });
      }

      try {
        const product = await database.product.findUnique({
          where: { id },
          include: {
            images: true,
          },
        });

        if (!product) {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        const existingImages = product.images;
        const imagesById = new Map(
          existingImages.map((image) => [image.id, image]),
        );

        // The request must contain every existing photograph
        // exactly once, with no photographs from other products.
        if (
          imageIds.length !== existingImages.length ||
          !imageIds.every((imageId) => imagesById.has(imageId))
        ) {
          return res.status(400).json({
            error: "Photograph list does not match product",
          });
        }

        const primaryImage = imagesById.get(imageIds[0]);

        // Prisma nested writes update the photograph order
        // and the primary image in one database operation.
        const updatedProduct = await database.product.update({
          where: { id },
          data: {
            image: primaryImage.imagePath,
            images: {
              update: imageIds.map((imageId, index) => ({
                where: { id: imageId },
                data: { sortOrder: index },
              })),
            },
          },
          include: {
            images: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            },
          },
        });

        return res.json(updatedProduct);
      } catch (error) {
        logServerError("PUT /api/admin/products images order failed", error);

        return res.status(500).json({
          error: "Could not reorder photographs",
        });
      }
    },
  );

  // Remove one photograph from a product gallery.
  router.delete(
    "/products/:id/images/:imageId",
    requireAdmin,
    async (req, res) => {
      const idText = req.params.id;
      const imageIdText = req.params.imageId;

      const validId = (value) =>
        /^[1-9]\d*$/.test(value) &&
        Number.isSafeInteger(Number(value)) &&
        Number(value) <= 2147483647;

      if (!validId(idText) || !validId(imageIdText)) {
        return res.status(400).json({
          error: "Invalid product or photograph ID",
        });
      }

      const id = Number(idText);
      const imageId = Number(imageIdText);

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

      try {
        const product = await database.product.findUnique({
          where: { id },
          include: {
            images: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            },
          },
        });

        if (!product) {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        const imageToRemove = product.images.find(
          (image) => image.id === imageId,
        );

        if (!imageToRemove) {
          return res.status(404).json({
            error: "Photograph not found in this product",
          });
        }

        // Keep at least one photograph for every product.
        if (product.images.length <= 1) {
          return res.status(400).json({
            error: "A product must have at least one photograph",
          });
        }

        const remainingImages = product.images.filter(
          (image) => image.id !== imageId,
        );

        // The first remaining photograph becomes primary.
        const primaryImage = remainingImages[0];

        const updatedProduct = await database.product.update({
          where: { id },
          data: {
            image: primaryImage.imagePath,
            images: {
              delete: { id: imageId },
              update: remainingImages.map((image, index) => ({
                where: { id: image.id },
                data: { sortOrder: index },
              })),
            },
          },
          include: {
            images: {
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            },
          },
        });

        return res.json(updatedProduct);
      } catch (error) {
        if (error.code === "P2025") {
          return res.status(404).json({
            error: "Product or photograph not found",
          });
        }

        logServerError("DELETE /api/admin/products image failed", error);

        return res.status(500).json({
          error: "Could not remove photograph",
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
