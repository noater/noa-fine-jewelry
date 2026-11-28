import { useEffect, useState } from "react";
import { useAdminSession } from "../context/AdminSessionContext";

const STATUSES = {
  NEW: "Received",
  PROCESSING: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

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
        dateStyle: "medium",
      });
}

export default function AdminOrders() {
  const { adminSession, setAdminSession } = useAdminSession();

  const [filter, setFilter] = useState("NEW");
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);

  const [expandedId, setExpandedId] = useState(null);
  const [selectedStatuses, setSelectedStatuses] = useState({});
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    if (!adminSession) return;

    const controller = new AbortController();

    async function loadOrders() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `/api/admin/orders?status=${filter}&page=${page}`,
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );

        const data = await response.json().catch(() => ({}));

        if (response.status === 401 || response.status === 403) {
          setAdminSession(null);
          throw new Error("Your admin session has expired.");
        }

        if (!response.ok) {
          throw new Error(data.error || "Could not load orders.");
        }

        if (!Array.isArray(data.orders)) {
          throw new Error("Invalid order information received.");
        }

        if (!controller.signal.aborted) {
          setOrders(data.orders);
          setHasMore(data.hasMore === true);
          setSelectedStatuses({});
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Could not load orders.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadOrders();

    return () => controller.abort();
  }, [adminSession, setAdminSession, filter, page, refresh]);

  function changeFilter(event) {
    setFilter(event.target.value);
    setPage(1);
    setExpandedId(null);
    setNotice("");
  }

  async function saveOrderStatus(order) {
    const newStatus = selectedStatuses[order.id] ?? order.status;

    if (newStatus === order.status || savingId !== null) return;

    setSavingId(order.id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/admin/orders/${order.id}/status`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.status === 401 || response.status === 403) {
        setAdminSession(null);
        throw new Error("Your admin session has expired.");
      }

      if (!response.ok) {
        throw new Error(data.error || "Could not update order status.");
      }

      setNotice(`Order NOA-${order.id} updated to ${STATUSES[data.status]}.`);

      setRefresh((current) => current + 1);
    } catch (err) {
      setError(err.message || "Could not update order status.");
    } finally {
      setSavingId(null);
    }
  }

  if (!adminSession) return null;

  return (
    <section className="admin-orders">
      <h2>Order Management</h2>

      <div className="admin-orders-toolbar">
        <label htmlFor="admin-order-filter">Display orders</label>

        <select id="admin-order-filter" value={filter} onChange={changeFilter}>
          <option value="NEW">Received</option>
          <option value="PROCESSING">In Progress</option>
          <option value="COMPLETED">Completed</option>
          <option value="CANCELLED">Cancelled</option>
          <option value="ALL">All Orders</option>
        </select>
      </div>

      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}

      {loading ? (
        <p role="status">Loading orders...</p>
      ) : orders.length === 0 ? (
        <p>No orders found in this category.</p>
      ) : (
        <div className="admin-orders-list">
          {orders.map((order) => {
            const isExpanded = expandedId === order.id;
            const selectedStatus = selectedStatuses[order.id] ?? order.status;

            const shippingAddress = [
              order.shippingAddress,
              order.shippingCity,
              order.shippingRegion,
              order.shippingPostalCode,
              order.shippingCountry,
            ]
              .filter(Boolean)
              .join(", ");

            return (
              <article className="admin-order-card" key={order.id}>
                <div className="admin-order-heading">
                  <div>
                    <h3>Order NOA-{order.id}</h3>
                    <p>{formatDate(order.createdAt)}</p>
                    <p>{order.customerName}</p>
                  </div>

                  <div>
                    <strong>{money(order.totalAmount, order.currency)}</strong>
                    <p>{STATUSES[order.status] ?? order.status}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : order.id)}
                  aria-expanded={isExpanded}
                >
                  {isExpanded ? "Hide Details" : "View Details"}
                </button>

                {isExpanded && (
                  <div className="admin-order-details">
                    <h4>Customer & Delivery</h4>
                    <p>{order.customerName}</p>
                    <p>{order.customerEmail}</p>
                    <p>{shippingAddress || "Address unavailable"}</p>

                    <h4>Jewelry</h4>

                    {(order.items ?? []).map((item) => (
                      <div key={item.id} className="admin-order-item">
                        <strong>{item.productName}</strong>
                        {item.goldColor && <p>14K Gold: {item.goldColor}</p>}
                        {item.ringSize && <p>US Size: {item.ringSize}</p>}
                        <p>
                          Quantity: {item.quantity} —{" "}
                          {money(
                            item.unitPrice * item.quantity,
                            order.currency,
                          )}
                        </p>
                      </div>
                    ))}

                    <div className="admin-order-status-controls">
                      <label htmlFor={`order-status-${order.id}`}>
                        Update Status
                      </label>

                      <select
                        id={`order-status-${order.id}`}
                        value={selectedStatus}
                        disabled={savingId !== null}
                        onChange={(event) =>
                          setSelectedStatuses((current) => ({
                            ...current,
                            [order.id]: event.target.value,
                          }))
                        }
                      >
                        {Object.entries(STATUSES).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={
                          savingId !== null || selectedStatus === order.status
                        }
                        onClick={() => saveOrderStatus(order)}
                      >
                        {savingId === order.id ? "Saving..." : "Save Status"}
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      <div className="admin-orders-pagination">
        <button
          type="button"
          disabled={loading || page === 1}
          onClick={() => setPage((current) => current - 1)}
        >
          Previous
        </button>

        <span>Page {page}</span>

        <button
          type="button"
          disabled={loading || !hasMore}
          onClick={() => setPage((current) => current + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
