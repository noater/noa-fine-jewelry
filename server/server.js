

import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { prisma } from "./db.js";

const PORT = process.env.PORT || 3000;

const app = createApp(prisma);

// Locate the React production build.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendDist = path.join(__dirname, "../dist");

// Serve React's built files.
app.use(express.static(frontendDist));

// Support React Router pages such as /checkout.
app.use((req, res, next) => {
  if (
    req.method !== "GET" ||
    req.path === "/api" ||
    req.path.startsWith("/api/") ||
    path.extname(req.path)
  ) {
    return next();
  }

    res.sendFile(path.join(frontendDist, "index.html"), (error) => {
    if (error) next(error);
  });
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
