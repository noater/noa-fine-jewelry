
import express from "express";
import cors from "cors";
import { prisma } from "./db.js";
import { requestLogger, logServerError } from "./logger.js";

const app = express();

// Record completed API requests.
app.use(requestLogger);

// Allow requests from the configured frontend.
app.use(cors({
  origin: process.env.FRONTEND_URL || "http://localhost:5173",
}));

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
    const products = await prisma.product.findMany({
      orderBy: { id: "asc" },
      include: {
        images: {
          orderBy: [
            { sortOrder: "asc" },
            { id: "asc" },
          ],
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

  res.status(500).json({
    error: "Internal server error",
  });
});

export default app;
