import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCart } from "../context/CartContext";

const INITIAL_CUSTOMER = {
  customerName: "",
  customerEmail: "",
  shippingAddress: "",
  shippingCity: "",
  shippingRegion: "",
  shippingPostalCode: "",
  shippingCountry: "",
};

const money = (amount) => `$${Number(amount).toFixed(2)}`;

const SHIPPING_FIELDS = [
  {
    name: "customerName",
    label: "Full name",
    autoComplete: "name",
    maxLength: 120,
    minLength: 2,
    required: true,
    fullWidth: true,
  },
  {
    name: "customerEmail",
    label: "Email address",
    type: "email",
    autoComplete: "email",
    maxLength: 254,
    required: true,
    fullWidth: true,
  },
  {
    name: "shippingAddress",
    label: "Street address and apartment",
    autoComplete: "street-address",
    maxLength: 200,
    minLength: 5,
    required: true,
    fullWidth: true,
  },
  {
    name: "shippingCity",
    label: "City",
    autoComplete: "address-level2",
    maxLength: 100,
    required: true,
  },
  {
    name: "shippingCountry",
    label: "Country",
    autoComplete: "country-name",
    maxLength: 80,
    minLength: 2,
    required: true,
  },
  {
    name: "shippingRegion",
    label: "State / region (optional)",
    autoComplete: "address-level1",
    maxLength: 100,
  },
  {
    name: "shippingPostalCode",
    label: "Postal code (optional)",
    autoComplete: "postal-code",
    maxLength: 30,
  },
];

export default function Checkout() {
  const {
    cartItems,
    getCartItemsWithProducts,
    getUnavailableCartItems,
    updateQuantity,
    removeFromCart,
    getCartTotal,
    clearCart,
    isCartLoading,
    isCartBusy,
    cartError,
    loadingProducts,
    productsError,
  } = useCart();

  const navigate = useNavigate();
  const [customer, setCustomer] = useState(INITIAL_CUSTOMER);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [orderSubmitted, setOrderSubmitted] = useState(false);

  const cartItemsWithProducts = getCartItemsWithProducts();
  const unavailableItems = getUnavailableCartItems();
  const total = getCartTotal();

  function handleCustomerChange(event) {
    const { name, value } = event.target;
    setCustomer((current) => ({ ...current, [name]: value }));
  }

  async function placeOrder(event) {
    event.preventDefault();
    if (submitting || orderSubmitted || isCartLoading || isCartBusy) {
      return;
    }
    setOrderError("");

    if (
      loadingProducts ||
      productsError ||
      cartError ||
      unavailableItems.length > 0 ||
      cartItemsWithProducts.length === 0
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        ...customer,
        items: cartItemsWithProducts.map((item) => ({
          productId: Number(item.id),
          quantity: Number(item.quantity),
          goldColor: String(item.goldColor ?? ""),
          ringSize: item.size == null ? null : String(item.size),
        })),
      };

      // Never send prices or totals; the backend reads prices from PostgreSQL.
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.error || "Could not place your order. Please try again.",
        );
      }
      if (!Number.isSafeInteger(data.orderId) || !Array.isArray(data.items)) {
        throw new Error(
          "The server returned an unexpected order confirmation.",
        );
      }

      // The server has confirmed that the order was saved.
      // Prevent another submission, even if clearing the cart fails.
      setOrderSubmitted(true);

      let cartCleared = false;

      try {
        const result = await clearCart();
        cartCleared = result?.success === true;
      } catch {
        // The order was already saved successfully.
        // A cart cleanup error must not trigger another order.
      }

      navigate("/order-confirmation", {
        state: {
          order: data,
          cartClearFailed: !cartCleared,
        },
        replace: true,
      });
    } catch (error) {
      setOrderError(
        error.message || "Could not connect to the server. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loadingProducts || isCartLoading) {
    return (
      <div className="page">
        <div className="container">
          <h1 className="page-title">Checkout</h1>
          <p role="status">Loading your jewelry cart...</p>
        </div>
      </div>
    );
  }

  if (productsError || (cartError && cartItems.length === 0)) {
    return (
      <div className="page">
        <div className="container">
          <h1 className="page-title">Checkout</h1>
          <p role="alert">
            {productsError || cartError} Please refresh the page and try again.
          </p>
        </div>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="page">
        <div className="container">
          <h1 className="page-title">Checkout</h1>
          <div className="checkout-items">
            <h2 className="checkout-section-title">Your cart is empty</h2>
            <p>Add a piece of jewelry to continue.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page">
      <div className="container">
        <h1 className="page-title">Checkout</h1>

        <form className="checkout-container" onSubmit={placeOrder}>
          <div>
            {cartError && (
              <p role="alert" className="checkout-error">
                {cartError}
              </p>
            )}
            <section className="checkout-items">
              <h2 className="checkout-section-title">Order Summary</h2>

              {cartItemsWithProducts.map((item) => (
                <div
                  className="checkout-item"
                  key={`${item.id}-${item.goldColor}-${item.size ?? ""}`}
                >
                  <img
                    src={
                      item.product.images?.[0]?.imagePath || item.product.image
                    }
                    alt={item.product.name}
                    className="checkout-item-image"
                  />

                  <div className="checkout-item-details">
                    <h3 className="checkout-item-name">{item.product.name}</h3>
                    <p className="checkout-item-price">
                      {money(item.product.price)} each
                    </p>
                    <p className="checkout-item-option">
                      14K Gold: {item.goldColor}
                    </p>
                    {item.size && (
                      <p className="checkout-item-option">
                        US Size: {item.size}
                      </p>
                    )}
                  </div>

                  <div className="checkout-item-controls">
                    <div className="quantity-controls">
                      <button
                        type="button"
                        className="quantity-btn"
                        disabled={submitting || orderSubmitted || isCartBusy}
                        onClick={() =>
                          updateQuantity(
                            item.id,
                            item.goldColor,
                            item.size,
                            item.quantity - 1,
                          )
                        }
                        aria-label={`Decrease quantity of ${item.product.name}`}
                      >
                        −
                      </button>
                      <span className="quantity-value">{item.quantity}</span>
                      <button
                        type="button"
                        className="quantity-btn"
                        disabled={
                          submitting ||
                          orderSubmitted ||
                          isCartBusy ||
                          item.quantity >= 20
                        }
                        onClick={() =>
                          updateQuantity(
                            item.id,
                            item.goldColor,
                            item.size,
                            item.quantity + 1,
                          )
                        }
                        aria-label={`Increase quantity of ${item.product.name}`}
                      >
                        +
                      </button>
                    </div>
                    <p className="checkout-item-total">
                      {money(item.product.price * item.quantity)}
                    </p>
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={submitting || orderSubmitted || isCartBusy}
                      onClick={() =>
                        removeFromCart(item.id, item.goldColor, item.size)
                      }
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}

              {unavailableItems.length > 0 && (
                <div role="alert" className="checkout-unavailable">
                  <h3>Some cart items are no longer available</h3>
                  <p>Please remove them before submitting your order.</p>
                  {unavailableItems.map((item, index) => (
                    <div
                      key={`${item.id}-${item.goldColor}-${item.size ?? ""}-${index}`}
                    >
                      <span>Unavailable product #{item.id} </span>
                      <button
                        type="button"
                        disabled={submitting || orderSubmitted || isCartBusy}
                        onClick={() =>
                          removeFromCart(item.id, item.goldColor, item.size)
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="checkout-items checkout-form-card">
              <h2 className="checkout-section-title">
                Contact &amp; Delivery Details
              </h2>

              <div className="checkout-form-grid">
                {SHIPPING_FIELDS.map((field) => (
                  <div
                    className={`checkout-field${field.fullWidth ? " checkout-field-full" : ""}`}
                    key={field.name}
                  >
                    <label htmlFor={`order-${field.name}`}>{field.label}</label>
                    <input
                      id={`order-${field.name}`}
                      name={field.name}
                      type={field.type || "text"}
                      autoComplete={field.autoComplete}
                      value={customer[field.name]}
                      onChange={handleCustomerChange}
                      maxLength={field.maxLength}
                      minLength={field.minLength}
                      required={Boolean(field.required)}
                      disabled={submitting}
                    />
                  </div>
                ))}
              </div>
            </section>
          </div>

          <aside className="checkout-summary">
            <h2 className="checkout-section-title">Total</h2>
            <div className="checkout-total">
              <p className="checkout-total-label">Subtotal:</p>
              <p className="checkout-total-value">{money(total)}</p>
            </div>
            <div className="checkout-total">
              <p className="checkout-total-label">Order Total:</p>
              <p className="checkout-total-value checkout-total-final">
                {money(total)}
              </p>
            </div>

            {orderError && (
              <p role="alert" className="checkout-error">
                {orderError}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary btn-large btn-block"
              disabled={
                submitting ||
                orderSubmitted ||
                isCartLoading ||
                isCartBusy ||
                Boolean(cartError) ||
                cartItemsWithProducts.length === 0 ||
                unavailableItems.length > 0
              }
            >
              {submitting ? "Placing Order..." : "Place Order"}
            </button>
          </aside>
        </form>
      </div>
    </div>
  );
}
