import { Router } from "express";
import { createRequireCustomer } from "./customerAuth.js";
import { logServerError } from "./logger.js";
import { createHash } from "node:crypto";

const ALLOWED_GOLD_COLORS = new Set(["Yellow Gold", "White Gold", "Rose Gold"]);

const ALLOWED_RING_SIZES = new Set(
  Array.from({ length: 25 }, (_, i) => String(4 + i * 0.25)),
);

function requireTrustedCartOrigin(req, res, next) {
  const origin = req.get("origin");

  const frontendOrigin = process.env.FRONTEND_URL || "http://localhost:5173";

  const serverOrigin = `${req.protocol}://${req.get("host")}`;

  if (origin && origin !== frontendOrigin && origin !== serverOrigin) {
    return res.status(403).json({
      error: "Request origin not allowed",
    });
  }

  next();
}

function requireTrustedCartJson(req, res, next) {
  if (!req.is("application/json")) {
    return res.status(415).json({
      error: "Content-Type must be application/json",
    });
  }

  return requireTrustedCartOrigin(req, res, next);
}
function parseCartItemId(value) {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);

  return Number.isSafeInteger(id) ? id : null;
}

function isCartQuantityLimitError(error) {
  const constraint = "CartItem_quantity_range_check";

  const details = [
    error?.meta?.database_error,
    error?.message,
    error?.cause?.message,
  ];

  const matchingErrorCode =
    error?.code === "P2004" ||
    error?.code === "23514" ||
    error?.cause?.code === "23514";

  const matchingConstraint =
    error?.constraint === constraint ||
    error?.cause?.constraint === constraint ||
    details.some(
      (value) => typeof value === "string" && value.includes(constraint),
    );

  return matchingErrorCode && matchingConstraint;
}

class CartMergeConflictError extends Error {}

function hashMergeItems(items) {
  // Use the same fingerprint regardless of item order.
  const normalized = items
    .map((item) => [
      item.productId,
      item.goldColor,
      item.ringSize,
      item.quantity,
    ])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  return createHash("sha256").update(JSON.stringify(normalized)).digest("hex");
}

function validMergeRequest(body) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 2 ||
    typeof body.mergeId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      body.mergeId,
    ) ||
    !Array.isArray(body.items) ||
    body.items.length < 1 ||
    body.items.length > 50
  ) {
    return false;
  }

  const selections = new Set();
  const allowedFields = new Set([
    "productId",
    "goldColor",
    "ringSize",
    "quantity",
  ]);

  for (const item of body.items) {
    if (
      !item ||
      typeof item !== "object" ||
      Array.isArray(item) ||
      Object.keys(item).length !== 4 ||
      Object.keys(item).some((key) => !allowedFields.has(key)) ||
      !Number.isSafeInteger(item.productId) ||
      item.productId < 1 ||
      item.productId > 2147483647 ||
      !ALLOWED_GOLD_COLORS.has(item.goldColor) ||
      typeof item.ringSize !== "string" ||
      !Number.isSafeInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20
    ) {
      return false;
    }

    const selectionKey = JSON.stringify([
      item.productId,
      item.goldColor,
      item.ringSize,
    ]);

    if (selections.has(selectionKey)) {
      return false;
    }

    selections.add(selectionKey);
  }

  return true;
}

export function createCustomerCartRouter(database) {
  const router = Router();
  const requireCustomer = createRequireCustomer(database);

  // Cart information is private and should not be cached.
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Retrieve the authenticated customer's cart.
  router.get("/", requireCustomer, async (req, res) => {
    try {
      const items = await database.cartItem.findMany({
        where: {
          userId: req.customer.id,
        },
        select: {
          id: true,
          productId: true,
          quantity: true,
          goldColor: true,
          ringSize: true,
        },
        orderBy: {
          updatedAt: "desc",
        },
      });

      return res.json({ items });
    } catch (error) {
      logServerError("GET /api/cart failed", error);

      return res.status(500).json({
        error: "Could not load your shopping cart",
      });
    }
  });

  // Merge guest selections into the authenticated customer's cart.

  // Merge guest selections into the authenticated customer's cart.
  // A merge ID makes retries safe without adding quantities twice.
  router.post(
    "/merge",
    requireCustomer,
    requireTrustedCartJson,
    async (req, res) => {
      if (!validMergeRequest(req.body)) {
        return res.status(400).json({
          error: "Invalid guest cart information",
        });
      }

      const { mergeId, items } = req.body;
      const userId = req.customer.id;
      const payloadHash = hashMergeItems(items);

      try {
        await database.$transaction(async (tx) => {
          // Claim this transfer ID before updating any cart items.
          // The unique database key prevents two simultaneous
          // requests from applying the same transfer twice.
          await tx.cartMerge.create({
            data: {
              userId,
              mergeId,
              payloadHash,
            },
          });

          const productIds = [...new Set(items.map((item) => item.productId))];

          const products = await tx.product.findMany({
            where: {
              id: { in: productIds },
              deletedAt: null,
            },
            select: {
              id: true,
              requiresSize: true,
            },
          });

          if (products.length !== productIds.length) {
            throw new CartMergeConflictError(
              "Some jewelry is no longer available.",
            );
          }

          const productsById = new Map(
            products.map((product) => [product.id, product]),
          );

          // Validate all selections before updating the cart.
          for (const item of items) {
            const product = productsById.get(item.productId);

            if (
              (product.requiresSize &&
                !ALLOWED_RING_SIZES.has(item.ringSize)) ||
              (!product.requiresSize && item.ringSize !== "")
            ) {
              throw new CartMergeConflictError(
                "Some jewelry options are no longer valid.",
              );
            }
          }

          // Add guest quantities to existing customer selections.
          for (const item of items) {
            await tx.cartItem.upsert({
              where: {
                userId_productId_goldColor_ringSize: {
                  userId,
                  productId: item.productId,
                  goldColor: item.goldColor,
                  ringSize: item.ringSize,
                },
              },
              create: {
                userId,
                productId: item.productId,
                goldColor: item.goldColor,
                ringSize: item.ringSize,
                quantity: item.quantity,
              },
              update: {
                quantity: {
                  increment: item.quantity,
                },
              },
            });
          }
        });

        return res.json({
          merged: true,
          alreadyMerged: false,
        });
      } catch (error) {
        // A duplicate merge ID may mean the browser is retrying
        // a transfer that already succeeded.
        if (error?.code === "P2002") {
          try {
            const previousMerge = await database.cartMerge.findUnique({
              where: {
                userId_mergeId: {
                  userId,
                  mergeId,
                },
              },
              select: {
                payloadHash: true,
              },
            });

            if (previousMerge) {
              if (previousMerge.payloadHash !== payloadHash) {
                return res.status(409).json({
                  error:
                    "This transfer ID was already used for different items.",
                });
              }

              return res.json({
                merged: true,
                alreadyMerged: true,
              });
            }
          } catch (lookupError) {
            logServerError("Checking existing cart merge failed", lookupError);
          }
        }

        if (error instanceof CartMergeConflictError) {
          return res.status(409).json({
            error: error.message,
          });
        }

        if (isCartQuantityLimitError(error)) {
          return res.status(409).json({
            error: "The combined quantity exceeds 20 for a jewelry selection.",
          });
        }

        logServerError("POST /api/cart/merge failed", error);

        return res.status(500).json({
          error: "Could not transfer your shopping cart",
        });
      }
    },
  );

  // Add jewelry to the authenticated customer's cart.
  router.post(
    "/",
    requireCustomer,
    requireTrustedCartJson,
    async (req, res) => {
      const body = req.body;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some(
          (key) =>
            !["productId", "goldColor", "ringSize", "quantity"].includes(key),
        )
      ) {
        return res.status(400).json({
          error: "Invalid cart information",
        });
      }

      const {
        productId,
        goldColor,
        ringSize: requestedRingSize,
        quantity = 1,
      } = body;

      const ringSize = requestedRingSize ?? "";

      if (
        !Number.isSafeInteger(productId) ||
        productId <= 0 ||
        !ALLOWED_GOLD_COLORS.has(goldColor) ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        quantity > 20 ||
        typeof ringSize !== "string"
      ) {
        return res.status(400).json({
          error: "Invalid product options or quantity",
        });
      }

      try {
        // Check the actual product in PostgreSQL.
        const product = await database.product.findFirst({
          where: {
            id: productId,
            deletedAt: null,
          },
          select: {
            id: true,
            requiresSize: true,
          },
        });

        if (!product) {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        // Ring sizes are required only for sized products.
        if (
          (product.requiresSize && !ALLOWED_RING_SIZES.has(ringSize)) ||
          (!product.requiresSize && ringSize !== "")
        ) {
          return res.status(400).json({
            error: "Invalid ring size for this product",
          });
        }

        // Repeated additions increase the existing quantity.
        const item = await database.cartItem.upsert({
          where: {
            userId_productId_goldColor_ringSize: {
              userId: req.customer.id,
              productId,
              goldColor,
              ringSize,
            },
          },
          create: {
            userId: req.customer.id,
            productId,
            goldColor,
            ringSize,
            quantity,
          },
          update: {
            quantity: {
              increment: quantity,
            },
          },
          select: {
            productId: true,
            goldColor: true,
            ringSize: true,
            quantity: true,
          },
        });

        return res.json({ item });
      } catch (error) {
        if (isCartQuantityLimitError(error)) {
          return res.status(409).json({
            error:
              "You can add a maximum of 20 pieces of the same jewelry option.",
          });
        }

        logServerError("POST /api/cart failed", error);

        return res.status(500).json({
          error: "Could not add product to cart",
        });
      }
    },
  );

  // Update the quantity of one customer-owned cart item.
  router.patch(
    "/:itemId",
    requireCustomer,
    requireTrustedCartJson,
    async (req, res) => {
      const itemId = parseCartItemId(req.params.itemId);
      const body = req.body;

      if (
        itemId === null ||
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !Number.isSafeInteger(body.quantity) ||
        body.quantity < 1 ||
        body.quantity > 20
      ) {
        return res.status(400).json({
          error: "Invalid cart item or quantity",
        });
      }

      try {
        const result = await database.cartItem.updateMany({
          where: {
            id: itemId,
            userId: req.customer.id,
          },
          data: {
            quantity: body.quantity,
          },
        });

        if (result.count === 0) {
          return res.status(404).json({
            error: "Cart item not found",
          });
        }

        return res.json({
          itemId,
          quantity: body.quantity,
        });
      } catch (error) {
        logServerError("PATCH /api/cart failed", error);

        return res.status(500).json({
          error: "Could not update cart item",
        });
      }
    },
  );

  // Remove one customer-owned cart item.
  router.delete(
    "/:itemId",
    requireCustomer,
    requireTrustedCartOrigin,
    async (req, res) => {
      const itemId = parseCartItemId(req.params.itemId);

      if (itemId === null) {
        return res.status(400).json({
          error: "Invalid cart item ID",
        });
      }

      try {
        const result = await database.cartItem.deleteMany({
          where: {
            id: itemId,
            userId: req.customer.id,
          },
        });

        if (result.count === 0) {
          return res.status(404).json({
            error: "Cart item not found",
          });
        }

        return res.json({
          itemId,
          removed: true,
        });
      } catch (error) {
        logServerError("DELETE /api/cart failed", error);

        return res.status(500).json({
          error: "Could not remove cart item",
        });
      }
    },
  );

  // Clear the authenticated customer's entire cart.
  router.delete(
    "/",
    requireCustomer,
    requireTrustedCartOrigin,
    async (req, res) => {
      try {
        const result = await database.cartItem.deleteMany({
          where: {
            userId: req.customer.id,
          },
        });

        return res.json({
          removedCount: result.count,
        });
      } catch (error) {
        logServerError("DELETE /api/cart failed", error);

        return res.status(500).json({
          error: "Could not clear your shopping cart",
        });
      }
    },
  );

  return router;
}
