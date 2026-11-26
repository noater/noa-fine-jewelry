import { Router } from "express";
import bcrypt from "bcryptjs";
import { rateLimit } from "express-rate-limit";
import { logServerError } from "./logger.js";
import jwt from "jsonwebtoken";

const DUMMY_CUSTOMER_PASSWORD_HASH =
  "$2b$12$05ddr8RMyaYhAmfrSLODmOW0HEoO220Q36/XeG.HBn0lyrzAlbYgG";

const CUSTOMER_COOKIE_NAME = "customer_session";
const CUSTOMER_SESSION_DURATION_MS = 60 * 60 * 1000;

const CUSTOMER_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "strict",
  secure: process.env.NODE_ENV === "production",
  path: "/api",
};

function getCustomerJwtSecret() {
  const secret = process.env.CUSTOMER_JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Customer authentication secret is not configured");
  }

  return secret;
}

const customerLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    error: "Too many login attempts. Please try again later.",
  },
});

const registrationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many registration attempts. Please try again later.",
  },
});

function requireTrustedJson(req, res, next) {
  if (!req.is("application/json")) {
    return res.status(415).json({
      error: "Content-Type must be application/json",
    });
  }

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

export function createRequireCustomer(database) {
  // Verify the customer session against PostgreSQL.
  return async function requireCustomer(req, res, next) {
    const token = req.cookies?.[CUSTOMER_COOKIE_NAME];

    if (!token) {
      return res.status(401).json({
        error: "Authentication required",
      });
    }

    let payload;

    try {
      payload = jwt.verify(token, getCustomerJwtSecret(), {
        algorithms: ["HS256"],
        issuer: "noa-fine-jewelry",
        audience: "noa-customer",
      });
    } catch {
      return res.status(401).json({
        error: "Invalid or expired session",
      });
    }

    const customerId = Number(payload?.sub);

    if (
      typeof payload !== "object" ||
      !/^[1-9]\d*$/.test(payload.sub ?? "") ||
      !Number.isSafeInteger(customerId)
    ) {
      return res.status(401).json({
        error: "Invalid session",
      });
    }

    try {
      const customer = await database.user.findUnique({
        where: { id: customerId },
        select: {
          id: true,
          email: true,
          role: true,
        },
      });

      if (!customer || customer.role !== "CUSTOMER") {
        return res.status(401).json({
          error: "Customer session is no longer valid",
        });
      }

      req.customer = {
        id: customer.id,
        email: customer.email,
        role: customer.role,
      };

      next();
    } catch (error) {
      logServerError("Customer session verification failed", error);

            return res.status(500).json({
        error: "Could not verify customer session",
      });
    }
  };
}

export function createCustomerAuthRouter(database) {
  const router = Router();
  const requireCustomer = createRequireCustomer(database);

  router.post(
    "/register",
    registrationLimiter,
    requireTrustedJson,
    async (req, res) => {
      const body = req.body;

      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => !["email", "password"].includes(key))
      ) {
        return res.status(400).json({
          error: "Invalid registration information",
        });
      }

      const { email, password } = body;

      if (typeof email !== "string" || typeof password !== "string") {
        return res.status(400).json({
          error: "Valid email and password are required",
        });
      }

      const normalizedEmail = email.trim().toLowerCase();

      if (
        normalizedEmail.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        password.length < 12 ||
        Buffer.byteLength(password, "utf8") > 72
      ) {
        return res.status(400).json({
          error:
            "Enter a valid email and a password of at least 12 characters (maximum 72 UTF-8 bytes)",
        });
      }

      try {
        const passwordHash = await bcrypt.hash(password, 12);

        const customer = await database.user.create({
          data: {
            email: normalizedEmail,
            passwordHash,
            role: "CUSTOMER",
          },
          select: {
            id: true,
            email: true,
            role: true,
          },
        });

        return res.status(201).json({
          message: "Customer account created successfully",
          user: customer,
        });
      } catch (error) {
        if (error.code === "P2002") {
          return res.status(409).json({
            error: "An account with this email already exists",
          });
        }

        logServerError("POST /api/auth/register failed", error);

        return res.status(500).json({
          error: "Could not create customer account",
        });
      }
    },
  );

  // Authenticate an existing customer.
  router.post(
    "/login",
    customerLoginLimiter,
    requireTrustedJson,
    async (req, res) => {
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
        const normalizedEmail = email.trim().toLowerCase();

        const customer = await database.user.findUnique({
          where: { email: normalizedEmail },
        });

        const isCustomer = customer?.role === "CUSTOMER";

        // Perform a bcrypt comparison even if no customer exists.
        const hashToCompare = isCustomer
          ? customer.passwordHash
          : DUMMY_CUSTOMER_PASSWORD_HASH;

        const passwordMatches = await bcrypt.compare(password, hashToCompare);

        if (!isCustomer || !passwordMatches) {
          return res.status(401).json({
            error: "Invalid email or password",
          });
        }

        const token = jwt.sign(
          { sub: String(customer.id) },
          getCustomerJwtSecret(),
          {
            algorithm: "HS256",
            expiresIn: "1h",
            issuer: "noa-fine-jewelry",
            audience: "noa-customer",
          },
        );

        res.cookie(CUSTOMER_COOKIE_NAME, token, {
          ...CUSTOMER_COOKIE_OPTIONS,
          maxAge: CUSTOMER_SESSION_DURATION_MS,
        });

        return res.json({
          user: {
            id: customer.id,
            email: customer.email,
            role: customer.role,
          },
        });
      } catch (error) {
        logServerError("POST /api/auth/login failed", error);

        return res.status(500).json({
          error: "Customer login is temporarily unavailable",
        });
      }
    },
  );
  // Return the currently authenticated customer.
  router.get("/me", requireCustomer, (req, res) => {
    res.json({
      user: req.customer,
    });
  });

  // Log out the current customer by clearing the session cookie.
  router.post("/logout", requireTrustedJson, (req, res) => {
    res.clearCookie(CUSTOMER_COOKIE_NAME, CUSTOMER_COOKIE_OPTIONS);

    res.set("Cache-Control", "no-store");

    return res.json({
      message: "Logged out successfully",
    });
  });

  return router;
}
