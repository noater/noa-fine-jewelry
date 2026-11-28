
import { Router } from "express";
import { createRequireCustomer } from "./customerAuth.js";
import { logServerError } from "./logger.js";

function requireTrustedOrigin(req, res, next) {
  const origin = req.get("origin");

  const frontendOrigin =
    process.env.FRONTEND_URL || "http://localhost:5173";

  const serverOrigin = `${req.protocol}://${req.get("host")}`;

  if (
    origin &&
    origin !== frontendOrigin &&
    origin !== serverOrigin
  ) {
    return res.status(403).json({
      error: "Request origin not allowed",
    });
  }

  next();
}

function requireJson(req, res, next) {
  if (!req.is("application/json")) {
    return res.status(415).json({
      error: "Content-Type must be application/json",
    });
  }

  next();
}

function validProductId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

export function createFavoritesRouter(database) {
  const router = Router();
  const requireCustomer = createRequireCustomer(database);

  // Never cache private favorites responses.
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  // Get the authenticated customer's favorites.
  router.get("/", requireCustomer, async (req, res) => {
    try {
      const favorites = await database.favorite.findMany({
        where: {
          userId: req.customer.id,
          product: {
            is: {
              deletedAt: null,
            },
          },
        },
        select: {
          productId: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      });

      return res.json({
        productIds: favorites.map(
          (favorite) => favorite.productId
        ),
      });
    } catch (error) {
      logServerError("GET /api/favorites failed", error);

      return res.status(500).json({
        error: "Could not load favorites",
      });
    }
  });

  // Add an active product to the customer's favorites.
  router.post(
    "/",
    requireCustomer,
    requireTrustedOrigin,
    requireJson,
    async (req, res) => {
      const body = req.body;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !validProductId(body.productId)
      ) {
        return res.status(400).json({
          error: "A valid product ID is required",
        });
      }

      const productId = body.productId;

      try {
        const product = await database.product.findFirst({
          where: {
            id: productId,
            deletedAt: null,
          },
          select: {
            id: true,
          },
        });

        if (!product) {
          return res.status(404).json({
            error: "Product not found",
          });
        }

        // Upsert prevents duplicate favorites.
        await database.favorite.upsert({
          where: {
            userId_productId: {
              userId: req.customer.id,
              productId,
            },
          },
          create: {
            userId: req.customer.id,
            productId,
          },
          update: {},
        });

        return res.json({
          productId,
          favorited: true,
        });
      } catch (error) {
        logServerError("POST /api/favorites failed", error);

        return res.status(500).json({
          error: "Could not save favorite",
        });
      }
    }
  );

  // Remove a product from the customer's favorites.
  router.delete(
    "/:productId",
    requireCustomer,
    requireTrustedOrigin,
    async (req, res) => {
      const rawId = req.params.productId;

      if (!/^[1-9]\d*$/.test(rawId)) {
        return res.status(400).json({
          error: "Invalid product ID",
        });
      }

      const productId = Number(rawId);

      if (!validProductId(productId)) {
        return res.status(400).json({
          error: "Invalid product ID",
        });
      }

      try {
        await database.favorite.deleteMany({
          where: {
            userId: req.customer.id,
            productId,
          },
        });

        return res.json({
          productId,
          favorited: false,
        });
      } catch (error) {
        logServerError("DELETE /api/favorites failed", error);

        return res.status(500).json({
          error: "Could not remove favorite",
        });
      }
    }
  );

  return router;
}
