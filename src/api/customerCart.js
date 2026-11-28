async function cartRequest(path = "", options = {}) {
  const response = await fetch(`/api/cart${path}`, {
    credentials: "include",
    cache: "no-store",
    ...options,
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Could not update your shopping cart.");
  }

  return data;
}

// Retrieve the current customer's cart from PostgreSQL.
export async function loadCustomerCart(signal) {
  const data = await cartRequest("", {
    method: "GET",
    signal,
  });

  if (!Array.isArray(data.items)) {
    throw new Error("Invalid cart response from server.");
  }

  return data.items.map((item) => {
    if (
      !Number.isSafeInteger(item.id) ||
      item.id <= 0 ||
      !Number.isSafeInteger(item.productId) ||
      item.productId <= 0 ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 20 ||
      typeof item.goldColor !== "string" ||
      typeof item.ringSize !== "string"
    ) {
      throw new Error("Invalid cart item received.");
    }

    // Convert database fields to the structure used by React.
    return {
      cartItemId: item.id,
      id: item.productId,
      quantity: item.quantity,
      goldColor: item.goldColor,
      size: item.ringSize || null,
    };
  });
}

// Add a product with its selected options.
export async function addCustomerCartItem({
  id,
  goldColor,
  size,
  quantity = 1,
}) {
  return cartRequest("", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      productId: id,
      goldColor,
      ringSize: size ?? "",
      quantity,
    }),
  });
}

// Change the quantity of a specific database cart item.
export async function changeCustomerCartQuantity(cartItemId, quantity) {
  return cartRequest(`/${cartItemId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ quantity }),
  });
}

// Remove one specific database cart item.
export async function removeCustomerCartItem(cartItemId) {
  return cartRequest(`/${cartItemId}`, {
    method: "DELETE",
  });
}

/**
 * Clear the authenticated customer's entire cart.
 * The server identifies the customer from the secure session.
 */
export async function clearCustomerCart() {
  return cartRequest("", {
    method: "DELETE",
  });
}
export async function mergeGuestCart(mergeId, items) {
  const response = await fetch("/api/cart/merge", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      mergeId,
      items,
    }),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Could not transfer your shopping cart.");
  }

  return data;
}
