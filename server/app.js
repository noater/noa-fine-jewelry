
import express from "express";
import cors from "cors";

// Create an Express application using the supplied database.
export function createApp(database) {
  const app = express();

  app.use(cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
  }));

  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      message: "NOA Fine Jewelry API is running",
    });
  });

  app.get("/api/products", async (req, res) => {
    try {
      const products = await database.product.findMany({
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
      console.error("Failed to fetch products:", error);

      res.status(500).json({
        error: "Could not load products",
      });
    }
  });

  return app;
}
