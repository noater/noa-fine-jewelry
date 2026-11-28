import { Link, useLocation } from "react-router-dom";

function money(amount, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(Number(amount));
}

export default function OrderConfirmation() {
  const location = useLocation();
  const order = location.state?.order;
  const cartClearFailed = location.state?.cartClearFailed === true;

  if (
    !order ||
    !Number.isSafeInteger(order.orderId) ||
    !Array.isArray(order.items)
  ) {
    return (
      <div className="page">
        <div className="container">
          <div className="order-success">
            <h1 className="order-success-title">
              No order confirmation available
            </h1>
            <p className="order-success-message">
              This page displays the confirmation immediately after an order
              request is submitted. If you have already submitted one, please do
              not submit it again without checking first.
            </p>
            <Link to="/" className="btn btn-primary">
              Back to shop
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const createdAt = new Date(order.createdAt);
  const orderDate = Number.isNaN(createdAt.getTime())
    ? "Not available"
    : createdAt.toLocaleDateString("en-US", { dateStyle: "long" });

  return (
    <div className="page">
      <div className="container">
        <div className="order-success">
          <h1 className="order-success-title">Thank You for Your Order!</h1>

          <p className="order-success-message">
            Your order has been received. Thank you for choosing NOA Fine
            Jewelry.
          </p>
          {cartClearFailed && (
            <p className="checkout-error" role="alert">
              Your order was received successfully, but we couldn't clear your
              shopping cart. Please don't submit the same items again.
            </p>
          )}
          <div className="order-confirmation-card">
            <div className="order-confirmation-row">
              <span>Order number:</span>
              <strong>NOA-{order.orderId}</strong>
            </div>
            <div className="order-confirmation-row">
              <span>Order date:</span>
              <strong>{orderDate}</strong>
            </div>
            <div className="order-confirmation-row">
              <span>Order status:</span>
              <strong>
                {order.status === "NEW" ? "Received" : order.status}
              </strong>
            </div>
          </div>

          <div className="order-items">
            <h2 className="checkout-section-title">Order Details</h2>
            {order.items.map((item, index) => (
              <div
                className="order-item"
                key={item.id ?? `${item.productId}-${index}`}
              >
                <div className="checkout-item-details">
                  <h3 className="checkout-item-name">{item.productName}</h3>
                  <p className="checkout-item-price">
                    {money(item.unitPrice, order.currency)} each
                  </p>
                  {item.goldColor && (
                    <p className="checkout-item-option">
                      14K Gold: {item.goldColor}
                    </p>
                  )}
                  {item.ringSize && (
                    <p className="checkout-item-option">
                      US Size: {item.ringSize}
                    </p>
                  )}
                  <p className="checkout-item-option">
                    Quantity: {item.quantity}
                  </p>
                </div>
                <p className="checkout-item-total">
                  {money(item.unitPrice * item.quantity, order.currency)}
                </p>
              </div>
            ))}
          </div>
          <div className="order-confirmation-total">
            <span>Order Total:</span>
            <strong>{money(order.totalAmount, order.currency)}</strong>
          </div>
          <Link to="/" className="btn btn-primary btn-large">
            Continue shopping
          </Link>
        </div>
      </div>
    </div>
  );
}
