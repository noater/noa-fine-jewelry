import express from "express";

const app = express();

app.get("/api/health", (req, res) => {
  res.json({
    status: "ok",
    message: "NOA Fine Jewelry API is running",
  });
});

export default app;