
import { createContext, useEffect, useState, useContext } from "react";

const CART_STORAGE_KEY = "noa-fine-jewelry-cart";

function loadSavedCart() {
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
        (item.size == null || typeof item.size === "string")
    );
  } catch {
    return [];
  }
}


export const CartContext = createContext(null);

export default function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState(loadSavedCart);

// Save cart whenever its contents change.
useEffect(() => {
  try {
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify(cartItems)
    );
  } catch {
    // Keep the cart usable even if browser storage is unavailable.
  }
}, [cartItems]);


  // Products are loaded from PostgreSQL through Express.
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      try {
        const response = await fetch("/api/products", {
          signal: controller.signal,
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

  function addToCart(productToAdd) {
    setCartItems((current) => {
      const existing = current.find(
        (item) =>
          item.id === productToAdd.id &&
          item.goldColor === productToAdd.goldColor &&
          item.size === productToAdd.size
      );

      if (existing) {
        return current.map((item) =>
          item.id === productToAdd.id &&
          item.goldColor === productToAdd.goldColor &&
          item.size === productToAdd.size
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [
        ...current,
        {
          id: productToAdd.id,
          goldColor: productToAdd.goldColor,
          size: productToAdd.size,
          quantity: 1,
        },
      ];
    });
  }

  function getCartItemsWithProducts() {
    return cartItems
      .map((item) => ({
        ...item,
        product: products.find(
          (product) => Number(product.id) === Number(item.id)
        ),
      }))
      .filter((item) => item.product);
  }

  // Identify cart items whose products are no longer available.
  function getUnavailableCartItems() {
    return cartItems.filter(
      (item) =>
        !products.some(
          (product) => Number(product.id) === Number(item.id)
        )
    );
  }

  function removeFromCart(productId, goldColor, size) {
    setCartItems((current) =>
      current.filter(
        (item) =>
          !(
            item.id === productId &&
            item.goldColor === goldColor &&
            item.size === size
          )
      )
    );
  }

  function updateQuantity(productId, goldColor, size, quantity) {
    if (quantity <= 0) {
      removeFromCart(productId, goldColor, size);
      return;
    }

    setCartItems((current) =>
      current.map((item) =>
        item.id === productId &&
        item.goldColor === goldColor &&
        item.size === size
          ? { ...item, quantity }
          : item
      )
    );
  }

  function getCartTotal() {
    return getCartItemsWithProducts().reduce(
      (total, item) =>
        total + item.product.price * item.quantity,
      0
    );
  }

  function clearCart() {
    setCartItems([]);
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
