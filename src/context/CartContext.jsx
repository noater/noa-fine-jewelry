import { createContext, useContext, useEffect, useRef, useState } from "react";

import { useAuth } from "./AuthContext";
import { useAdminSession } from "./AdminSessionContext";

import {
  loadCustomerCart,
  addCustomerCartItem,
  changeCustomerCartQuantity,
  removeCustomerCartItem,
  clearCustomerCart,
  mergeGuestCart,
} from "../api/customerCart";

const CART_STORAGE_KEY = "noa-fine-jewelry-cart";
const CART_MERGE_KEY = "noa-fine-jewelry-pending-cart-merge";

export const CartContext = createContext(null);

function loadSavedGuestCart() {
  try {
    const saved = localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return [];

    const items = JSON.parse(saved);
    if (!Array.isArray(items)) return [];

    return items.filter(
      (item) =>
        item &&
        Number.isSafeInteger(item.id) &&
        item.id > 0 &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0 &&
        typeof item.goldColor === "string" &&
        (item.size == null || typeof item.size === "string"),
    );
  } catch {
    return [];
  }
}

function sameSelection(item, productId, goldColor, size) {
  return (
    item.id === productId &&
    item.goldColor === goldColor &&
    (item.size ?? null) === (size ?? null)
  );
}

export default function CartProvider({ children }) {
  const { user, isAuthLoading } = useAuth();
  const { adminSession, isCheckingAdmin } = useAdminSession();

  const customerId = user?.role === "CUSTOMER" ? user.id : null;

  const scope =
    isAuthLoading || isCheckingAdmin
      ? "checking"
      : adminSession
        ? "admin"
        : customerId !== null
          ? `customer:${customerId}`
          : "guest";

  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const busyRef = useRef(false);
  const mergeInFlightRef = useRef(false);

  // Guest cart: browser storage only.
  const [guestCartItems, setGuestCartItems] = useState(loadSavedGuestCart);

  // Customer cart: server data only.
  const [customerCart, setCustomerCart] = useState({
    userId: null,
    status: "loading",
    items: [],
    error: "",
  });

  const [isCartBusy, setIsCartBusy] = useState(false);
  const [mutationError, setMutationError] = useState("");

  // Keep guest selections in browser storage.
  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(guestCartItems));
    } catch {
      // Guest cart remains usable in memory.
    }
  }, [guestCartItems]);

  // Reset pending UI state when accounts change.
  useEffect(() => {
    busyRef.current = false;
    setIsCartBusy(false);
    setMutationError("");
  }, [scope]);

  // Load the correct customer's cart from Neon.
  useEffect(() => {
    if (!scope.startsWith("customer:")) {
      return;
    }

    const controller = new AbortController();

    setCustomerCart({
      userId: customerId,
      status: "loading",
      items: [],
      error: "",
    });

    async function load() {
      try {
        const items = await loadCustomerCart(controller.signal);

        if (!controller.signal.aborted) {
          setCustomerCart({
            userId: customerId,
            status: "ready",
            items,
            error: "",
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          setCustomerCart({
            userId: customerId,
            status: "error",
            items: [],
            error:
              "Could not load your personal cart. Please refresh and try again.",
          });
        }
      }
    }

    load();

    return () => controller.abort();
  }, [scope, customerId]);

  // Product information always comes from Express.
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      try {
        const response = await fetch("/api/products", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Could not load jewelry products.");
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("Invalid product data received.");
        }

        if (!controller.signal.aborted) {
          setProducts(data);
          setProductsError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setProductsError(error.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingProducts(false);
        }
      }
    }

    loadProducts();

    return () => controller.abort();
  }, []);

  const isCustomer = scope.startsWith("customer:");

  const customerCartReady =
    isCustomer &&
    customerCart.userId === customerId &&
    customerCart.status === "ready";

  const isCartTransferPending = isCustomer && guestCartItems.length > 0;

  const isCartLoading =
    scope === "checking" ||
    (isCustomer &&
      (customerCart.userId !== customerId ||
        customerCart.status === "loading" ||
        (isCartTransferPending && !mutationError)));

  const cartError =
    isCustomer &&
    customerCart.userId === customerId &&
    customerCart.status === "error"
      ? customerCart.error
      : mutationError;

  // Never expose customer data during account changes.
  const cartItems =
    scope === "guest"
      ? guestCartItems
      : customerCartReady
        ? customerCart.items
        : [];

  // Transfer browser cart selections after customer authentication.
  useEffect(() => {
    if (
      !customerCartReady ||
      guestCartItems.length === 0 ||
      mergeInFlightRef.current ||
      busyRef.current
    ) {
      return;
    }

    const startingScope = scope;

    const items = guestCartItems.map((item) => ({
      productId: item.id,
      goldColor: item.goldColor,
      ringSize: item.size ?? "",
      quantity: item.quantity,
    }));

    let pending;

    try {
      const saved = localStorage.getItem(CART_MERGE_KEY);

      if (saved) {
        pending = JSON.parse(saved);

        // Never reuse another account's transfer or change
        // the contents belonging to an existing transfer ID.
        if (
          pending?.userId !== customerId ||
          typeof pending.mergeId !== "string" ||
          JSON.stringify(pending.items) !== JSON.stringify(items)
        ) {
          setMutationError(
            "A previous cart transfer needs attention. Your guest selections have been preserved.",
          );
          return;
        }
      } else {
        pending = {
          userId: customerId,
          mergeId: crypto.randomUUID(),
          items,
        };

        // Persist before calling the server.
        localStorage.setItem(CART_MERGE_KEY, JSON.stringify(pending));
      }
    } catch {
      setMutationError(
        "Could not prepare your cart transfer. Your guest selections are safe.",
      );
      return;
    }

    mergeInFlightRef.current = true;
    busyRef.current = true;
    setIsCartBusy(true);
    setMutationError("");

    async function transferGuestCart() {
      try {
        const result = await mergeGuestCart(pending.mergeId, pending.items);

        if (result?.merged !== true) {
          throw new Error("Unexpected cart transfer response.");
        }

        if (scopeRef.current !== startingScope) return;

        // Load the merged database cart before removing
        // anything from browser storage.
        const updatedItems = await loadCustomerCart();

        if (scopeRef.current !== startingScope) return;

        // Keep the guest cart until both server operations succeed.
        localStorage.setItem(CART_STORAGE_KEY, "[]");
        localStorage.removeItem(CART_MERGE_KEY);

        setGuestCartItems([]);
        setCustomerCart({
          userId: customerId,
          status: "ready",
          items: updatedItems,
          error: "",
        });
      } catch (error) {
        if (scopeRef.current === startingScope) {
          setMutationError(
            `${error.message || "Could not transfer your cart."} Your guest selections are preserved. Refresh the page to retry.`,
          );
        }
      } finally {
        mergeInFlightRef.current = false;

        if (scopeRef.current === startingScope) {
          busyRef.current = false;
          setIsCartBusy(false);
        }
      }
    }

    void transferGuestCart();
  }, [scope, customerId, customerCartReady, guestCartItems]);

  function failure(message) {
    setMutationError(message);
    return { success: false, error: message };
  }

  // Run one customer cart operation at a time.
  async function runCustomerMutation(operation, clearAfter = false) {
    if (!customerCartReady || isCartLoading) {
      return failure("Your personal cart is not ready.");
    }

    if (busyRef.current) {
      return {
        success: false,
        error: "Please finish the current cart update first.",
      };
    }

    const startingScope = scope;

    busyRef.current = true;
    setIsCartBusy(true);
    setMutationError("");

    try {
      await operation();

      if (scopeRef.current !== startingScope) {
        return {
          success: false,
          error: "Your account changed during the update.",
        };
      }

      // Refresh database cart IDs and quantities after changes.
      const items = clearAfter ? [] : await loadCustomerCart();

      if (scopeRef.current !== startingScope) {
        return {
          success: false,
          error: "Your account changed during the update.",
        };
      }

      setCustomerCart({
        userId: customerId,
        status: "ready",
        items,
        error: "",
      });

      return { success: true };
    } catch (error) {
      const message = error.message || "Could not update your shopping cart.";

      if (scopeRef.current === startingScope) {
        setMutationError(message);
      }

      return { success: false, error: message };
    } finally {
      if (scopeRef.current === startingScope) {
        busyRef.current = false;
        setIsCartBusy(false);
      }
    }
  }

  async function addToCart(productToAdd) {
    if (scope === "checking" || scope === "admin") {
      return failure("Shopping is unavailable in this session.");
    }

    if (scope === "guest") {
      let exceededLimit = false;

      setGuestCartItems((current) => {
        const existing = current.find((item) =>
          sameSelection(
            item,
            productToAdd.id,
            productToAdd.goldColor,
            productToAdd.size,
          ),
        );

        if (existing) {
          if (existing.quantity >= 20) {
            exceededLimit = true;
            return current;
          }

          return current.map((item) =>
            sameSelection(
              item,
              productToAdd.id,
              productToAdd.goldColor,
              productToAdd.size,
            )
              ? { ...item, quantity: item.quantity + 1 }
              : item,
          );
        }

        return [
          ...current,
          {
            id: productToAdd.id,
            goldColor: productToAdd.goldColor,
            size: productToAdd.size ?? null,
            quantity: 1,
          },
        ];
      });

      // Guest cart updates don't require network requests.
      return exceededLimit
        ? failure("Maximum quantity is 20.")
        : { success: true };
    }

    return runCustomerMutation(() =>
      addCustomerCartItem({
        id: productToAdd.id,
        goldColor: productToAdd.goldColor,
        size: productToAdd.size,
        quantity: 1,
      }),
    );
  }

  async function removeFromCart(productId, goldColor, size) {
    if (scope === "guest") {
      setGuestCartItems((current) =>
        current.filter(
          (item) => !sameSelection(item, productId, goldColor, size),
        ),
      );
      return { success: true };
    }

    if (!customerCartReady) {
      return failure("Your personal cart is not ready.");
    }

    const item = cartItems.find((entry) =>
      sameSelection(entry, productId, goldColor, size),
    );

    if (!item) {
      return failure("Cart item not found.");
    }

    return runCustomerMutation(() => removeCustomerCartItem(item.cartItemId));
  }

  async function updateQuantity(productId, goldColor, size, quantity) {
    if (quantity <= 0) {
      return removeFromCart(productId, goldColor, size);
    }

    if (!Number.isSafeInteger(quantity) || quantity > 20) {
      return failure("Quantity must be between 1 and 20.");
    }

    if (scope === "guest") {
      setGuestCartItems((current) =>
        current.map((item) =>
          sameSelection(item, productId, goldColor, size)
            ? { ...item, quantity }
            : item,
        ),
      );
      return { success: true };
    }

    if (!customerCartReady) {
      return failure("Your personal cart is not ready.");
    }

    const item = cartItems.find((entry) =>
      sameSelection(entry, productId, goldColor, size),
    );

    if (!item) {
      return failure("Cart item not found.");
    }

    return runCustomerMutation(() =>
      changeCustomerCartQuantity(item.cartItemId, quantity),
    );
  }

  async function clearCart() {
    if (scope === "guest") {
      setGuestCartItems([]);
      return { success: true };
    }

    if (!customerCartReady) {
      return failure("Your personal cart is not ready.");
    }

    return runCustomerMutation(() => clearCustomerCart(), true);
  }

  function getCartItemsWithProducts() {
    return cartItems
      .map((item) => ({
        ...item,
        product: products.find((product) => product.id === item.id),
      }))
      .filter((item) => item.product);
  }

  function getUnavailableCartItems() {
    return cartItems.filter(
      (item) => !products.some((product) => product.id === item.id),
    );
  }

  function getCartTotal() {
    return getCartItemsWithProducts().reduce(
      (total, item) => total + item.product.price * item.quantity,
      0,
    );
  }

  return (
    <CartContext.Provider
      value={{
        cartItems,
        addToCart,
        getCartItemsWithProducts,
        getUnavailableCartItems,
        removeFromCart,
        updateQuantity,
        getCartTotal,
        clearCart,
        isCartLoading,
        isCartBusy,
        cartError,
        loadingProducts,
        productsError,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
