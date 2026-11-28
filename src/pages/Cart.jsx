
import { Link } from "react-router-dom";
import { useCart } from "../context/CartContext";

const money = (amount) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount);

export default function Cart() {
  const {
    cartItems,
    getCartItemsWithProducts,
    getUnavailableCartItems,
    getCartTotal,
    isCartLoading,
    cartError,
    loadingProducts,
    productsError,
    updateQuantity,
    removeFromCart,
    isCartBusy,
  } = useCart();

  const items = getCartItemsWithProducts();
  const unavailableItems = getUnavailableCartItems();
  const total = getCartTotal();

  if (isCartLoading || loadingProducts) {
    return (
      <div className="page cart-page">
        <div className="container">
          <h1 className="page-title">Your Cart</h1>
          <p role="status">Loading your jewelry cart...</p>
        </div>
      </div>
    );
  }

  if (productsError || (cartError && cartItems.length === 0)) {
    return (
      <div className="page cart-page">
        <div className="container">
          <h1 className="page-title">Your Cart</h1>
          <p role="alert">
            {cartError || productsError}
          </p>
        </div>
      </div>
    );
  }

  if (cartItems.length === 0) {
    return (
      <div className="page cart-page">
        <div className="container">
          <h1 className="page-title">Your Cart</h1>

          <section className="checkout-items">
            <h2 className="checkout-section-title">
              Your cart is empty
            </h2>

            <p>Discover a piece of jewelry you'll love.</p>

            <Link to="/" className="btn btn-primary">
              Continue Shopping
            </Link>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="page cart-page">
      <div className="container">
        <h1 className="page-title">Your Cart</h1>

        <div className="checkout-container">
          <section className="checkout-items">
            <h2 className="checkout-section-title">
              Your Jewelry
            </h2>
          {cartError && (
            <p role="alert" className="checkout-error">
          {cartError}
            </p>
             )}
            {items.map((item) => (
              <div
                className="checkout-item"
                key={`${item.id}-${item.goldColor}-${item.size ?? ""}`}
              >
                <Link to={`/product/${item.id}`}>
                  <img
                    src={
                      item.product.images?.[0]?.imagePath ||
                      item.product.image
                    }
                    alt={item.product.name}
                    className="checkout-item-image"
                  />
                </Link>

                <div className="checkout-item-details">
                  <h3 className="checkout-item-name">
                    <Link to={`/product/${item.id}`}>
                      {item.product.name}
                    </Link>
                  </h3>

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
      disabled={isCartBusy || item.quantity <= 1}
      onClick={() =>
        updateQuantity(
          item.id,
          item.goldColor,
          item.size,
          item.quantity - 1
        )
      }
      aria-label={`Decrease quantity of ${item.product.name}`}
    >
      −
    </button>

    <span className="quantity-value">
      {item.quantity}
    </span>

    <button
      type="button"
      className="quantity-btn"
      disabled={isCartBusy || item.quantity >= 20}
      onClick={() =>
        updateQuantity(
          item.id,
          item.goldColor,
          item.size,
          item.quantity + 1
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
    disabled={isCartBusy}
    onClick={() =>
      removeFromCart(
        item.id,
        item.goldColor,
        item.size
      )
    }
  >
    Remove
  </button>
</div>

              </div>
            ))}

            {unavailableItems.length > 0 && (
              <div className="checkout-unavailable" role="alert">
                <h3>Some jewelry is no longer available</h3>

                <p>
                  These items must be removed before checkout.
                </p>

                {unavailableItems.map((item, index) => (
  <div key={`${item.id}-${index}`}>
    <span>Product #{item.id} </span>

    <button
      type="button"
      className="btn btn-secondary btn-small"
      disabled={isCartBusy}
      onClick={() =>
        removeFromCart(
          item.id,
          item.goldColor,
          item.size
        )
      }
    >
      Remove
    </button>
  </div>
))}
              </div>
            )}
          </section>

          <aside className="checkout-summary">
            <h2 className="checkout-section-title">
              Order Summary
            </h2>

            <div className="checkout-total">
              <span className="checkout-total-label">
                Subtotal
              </span>

              <strong className="checkout-total-value">
                {money(total)}
              </strong>
            </div>




{unavailableItems.length === 0 && (
  isCartBusy ? (
    <p role="status">Updating your cart...</p>
  ) : (
    <Link
      to="/checkout"
      className="btn btn-primary btn-large btn-block"
    >
      Proceed to Checkout
    </Link>
  )
)}


            <Link
              to="/"
              className="btn btn-secondary btn-block"
            >
              Continue Shopping
            </Link>
          </aside>
        </div>
      </div>
    </div>
  );
}
