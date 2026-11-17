
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { logServerError } from "./logger.js";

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

  // Verify administrator credentials.
  router.post("/login", async (req, res) => {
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

      const token = jwt.sign(
        { sub: String(admin.id) },
        secret,
        {
          algorithm: "HS256",
          expiresIn: "1h",
          issuer: "noa-fine-jewelry",
          audience: "noa-admin",
        }
      );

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

    if (
      typeof payload !== "object" ||
      !/^[1-9]\d*$/.test(payload.sub ?? "")
    ) {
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

  // End the browser's admin session.
  router.post("/logout", (req, res) => {
    res.clearCookie(COOKIE_NAME, COOKIE_OPTIONS);
    res.json({ success: true });
  });

  return router;
}
