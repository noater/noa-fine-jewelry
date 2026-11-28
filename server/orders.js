import { Router } from "express";
import { logServerError } from "./logger.js";
import { createRequireCustomer } from "./customerAuth.js";

const MAX_PRODUCT_ID = 2147483647;
const MAX_ORDER_AMOUNT = 2147483647;

class OrderValidationError extends Error {}

function validText(value, maxLength, minLength = 1) {
  return (
    typeof value === "string" &&
    value.trim().length >= minLength &&
    value.trim().length <= maxLength
  );
}

function validOptionalText(value, maxLength) {
  return (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim().length <= maxLength)
  );
}

function validOrderRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }

  const allowedFields = new Set([
    "customerName",
    "customerEmail",
    "shippingAddress",
    "shippingCity",
    "shippingRegion",
    "shippingPostalCode",
    "shippingCountry",
    "items",
  ]);

  if (Object.keys(body).some((key) => !allowedFields.has(key))) {
    return false;
  }

  if (
    !validText(body.customerName, 120, 2) ||
    !validText(body.customerEmail, 254, 3) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.customerEmail.trim()) ||
    !validText(body.shippingAddress, 200, 5) ||
    !validText(body.shippingCity, 100) ||
    !validText(body.shippingCountry, 80, 2) ||
    !validOptionalText(body.shippingRegion, 100) ||
    !validOptionalText(body.shippingPostalCode, 30)
  ) {
    return false;
  }

  if (
    !Array.isArray(body.items) ||
    body.items.length < 1 ||
    body.items.length > 20
  ) {
    return false;
  }

  return body.items.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return false;
    }

    const allowedItemFields = new Set([
      "productId",
      "quantity",
      "goldColor",
      "ringSize",
    ]);

    return (
      Object.keys(item).every((key) => allowedItemFields.has(key)) &&
      Number.isSafeInteger(item.productId) &&
      item.productId > 0 &&
      item.productId <= MAX_PRODUCT_ID &&
      Number.isSafeInteger(item.quantity) &&
      item.quantity >= 1 &&
      item.quantity <= 20 &&
      validText(item.goldColor, 40) &&
      validOptionalText(item.ringSize, 40)
    );
  });
}

export function createOrdersRouter(database) {
  const router = Router();

  const requireCustomer = createRequireCustomer(database);
  // Return only orders belonging to the authenticated customer.
  router.get("/mine", requireCustomer, async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const orders = await database.order.findMany({
        where: {
          userId: req.customer.id,
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          createdAt: true,
          status: true,
          totalAmount: true,
          currency: true,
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

      return res.json({ orders });
    } catch (error) {
      logServerError("GET /api/orders/mine failed", error);

      return res.status(500).json({
        error: "Could not load orders",
      });
    }
  });

  // Guest checkout: register an order without taking payment.
  router.post("/", requireCustomer, async (req, res) => {
    const body = req.body;

    if (!validOrderRequest(body)) {
      return res.status(400).json({
        error: "Invalid order information",
      });
    }

    try {
      // Verify products and save the order atomically.
      const order = await database.$transaction(async (tx) => {
        const productIds = [
          ...new Set(body.items.map((item) => item.productId)),
        ];

        const products = await tx.product.findMany({
          where: {
            id: { in: productIds },
            deletedAt: null,
          },
          select: {
            id: true,
            name: true,
            price: true,
            requiresSize: true,
          },
        });

        if (products.length !== productIds.length) {
          throw new OrderValidationError("Some products are unavailable");
        }

        const productsById = new Map(
          products.map((product) => [product.id, product]),
        );

        let totalAmount = 0;

        const orderItems = body.items.map((item) => {
          const product = productsById.get(item.productId);

          if (
            !product ||
            !Number.isSafeInteger(product.price) ||
            product.price <= 0
          ) {
            throw new OrderValidationError("Invalid product information");
          }

          if (product.requiresSize && !validText(item.ringSize, 40)) {
            throw new OrderValidationError("Ring size is required");
          }

          const lineTotal = product.price * item.quantity;

          totalAmount += lineTotal;

          if (
            !Number.isSafeInteger(totalAmount) ||
            totalAmount > MAX_ORDER_AMOUNT
          ) {
            throw new OrderValidationError("Order total is too large");
          }

          return {
            productId: product.id,
            productName: product.name,
            unitPrice: product.price,
            quantity: item.quantity,
            goldColor: item.goldColor.trim(),
            ringSize:
              typeof item.ringSize === "string"
                ? item.ringSize.trim() || null
                : null,
          };
        });

        return tx.order.create({
          data: {
            userId: req.customer.id,
            customerName: body.customerName.trim(),
            customerEmail: body.customerEmail.trim().toLowerCase(),
            shippingAddress: body.shippingAddress.trim(),
            shippingCity: body.shippingCity.trim(),
            shippingRegion: body.shippingRegion?.trim() || null,
            shippingPostalCode: body.shippingPostalCode?.trim() || null,
            shippingCountry: body.shippingCountry.trim(),
            totalAmount,
            currency: "USD",
            status: "NEW",
            items: {
              create: orderItems,
            },
          },
          include: {
            items: true,
          },
        });
      });

      return res.status(201).json({
        orderId: order.id,
        customerName: order.customerName,
        totalAmount: order.totalAmount,
        currency: order.currency,
        status: order.status,
        createdAt: order.createdAt,
        items: order.items,
        message: "Order received",
      });
    } catch (error) {
      if (error instanceof OrderValidationError) {
        return res.status(400).json({
          error: error.message,
        });
      }

      logServerError("POST /api/orders failed", error);

      return res.status(500).json({
        error: "Could not create order",
      });
    }
  });

  return router;
}
