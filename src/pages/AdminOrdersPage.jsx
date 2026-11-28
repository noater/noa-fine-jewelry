import { Link, Navigate } from "react-router-dom";
import AdminOrders from "../components/AdminOrders";
import { useAdminSession } from "../context/AdminSessionContext";
import "./Admin.css";

export default function AdminOrdersPage() {
  const { adminSession, isCheckingAdmin } = useAdminSession();

  if (isCheckingAdmin) {
    return <p role="status">Checking administrator session...</p>;
  }

  if (!adminSession) {
    return <Navigate to="/admin" replace />;
  }

  return (
    <main className="admin-page admin-dashboard">
      <h1>NOA Fine Jewelry — Admin Orders</h1>

      <nav className="admin-dashboard-tabs" aria-label="Admin sections">
        <Link to="/admin">Products</Link>
        <Link to="/admin/orders" aria-current="page">
          Orders
        </Link>
      </nav>

      <AdminOrders />
    </main>
  );
}
