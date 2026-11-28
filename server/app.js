import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { requestLogger, logServerError } from "./logger.js";
import { createAdminRouter } from "./adminAuth.js";
import { createOrdersRouter } from "./orders.js";
import { createCustomerAuthRouter } from "./customerAuth.js";
import { createFavoritesRouter } from "./favorites.js";
import { createCustomerCartRouter } from "./customerCart.js";

// Create an Express application using the supplied database.
export function createApp(database) {
  const app = express();

  // Record completed API requests.
  app.use(requestLogger);

  // Allow requests from the configured frontend.
  app.use(
    cors({
      origin: process.env.FRONTEND_URL || "http://localhost:5173",
      credentials: true,
    }),
  );

  // Parse JSON request bodies and authentication cookies.
  app.use(express.json({ limit: "16kb" }));
  app.use(cookieParser());

  // Admin authentication routes.
  app.use("/api/admin", createAdminRouter(database));

  // Customer authentication routes.
  app.use("/api/auth", createCustomerAuthRouter(database));

  // Customer favorites routes.
  app.use("/api/favorites", createFavoritesRouter(database));

  app.use("/api/cart", createCustomerCartRouter(database));

  // Guest checkout routes.
  app.use("/api/orders", createOrdersRouter(database));

  // Health endpoint.
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      message: "NOA Fine Jewelry API is running",
    });
  });

  // Retrieve products and their gallery images.
  app.get("/api/products", async (req, res) => {
    try {
      const products = await database.product.findMany({
        where: { deletedAt: null },
        orderBy: { id: "asc" },
        include: {
          images: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
          },
        },
      });

      res.json(products);
    } catch (error) {
      logServerError("GET /api/products failed", error);

      res.status(500).json({
        error: "Could not load products",
      });
    }
  });

  // Handle unexpected Express errors.
  app.use((error, req, res, next) => {
    logServerError("Unhandled API error", error);

    if (res.headersSent) {
      return next(error);
    }

    if (error.status === 400 && error.type === "entity.parse.failed") {
      return res.status(400).json({
        error: "Invalid JSON request",
      });
    }

    res.status(500).json({
      error: "Internal server error",
    });
  });

  return app;
}
