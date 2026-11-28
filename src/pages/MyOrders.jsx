import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

function money(amount, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(Number(amount));
}

function formatDate(value) {
  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-US", {
        dateStyle: "long",
      });
}

const STATUS_LABELS = {
  NEW: "Received",
  PROCESSING: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export default function MyOrders() {
  const [orders, setOrders] = useState([]);
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadOrders() {
      try {
        const response = await fetch("/api/orders/mine", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.error || "Could not load your orders.");
        }

        if (!Array.isArray(data.orders)) {
          throw new Error("Invalid order information received.");
        }

        if (!controller.signal.aborted) {
          setOrders(data.orders);
          setStatus("ready");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError("We couldn't load your orders. Please try again.");
          setStatus("error");
        }
      }
    }

    void loadOrders();

    return () => controller.abort();
  }, []);

  return (
    <div className="page">
      <div className="container">
        <h1 className="page-title">My Orders</h1>

        {status === "loading" && <p role="status">Loading your orders...</p>}

        {status === "error" && (
          <p role="alert" className="checkout-error">
            {error}
          </p>
        )}

        {status === "ready" && orders.length === 0 && (
          <section className="checkout-items">
            <h2 className="checkout-section-title">No orders yet</h2>
            <p>When you place an order, you can find it here.</p>
            <Link to="/" className="btn btn-primary">
              Explore Jewelry
            </Link>
          </section>
        )}

        {status === "ready" &&
          orders.map((order) => (
            <section className="order-confirmation-card" key={order.id}>
              <div className="order-confirmation-row">
                <strong>Order NOA-{order.id}</strong>
                <span>{STATUS_LABELS[order.status] || order.status}</span>
              </div>

              <div className="order-confirmation-row">
                <span>Order Date</span>
                <span>{formatDate(order.createdAt)}</span>
              </div>

              <div className="order-items">
                {(order.items || []).map((item) => (
                  <div className="order-item" key={item.id}>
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
                <span>Order Total</span>
                <strong>{money(order.totalAmount, order.currency)}</strong>
              </div>
            </section>
          ))}
      </div>
    </div>
  );
}
