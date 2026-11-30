import { Navigate, Route, Routes } from "react-router-dom";
import Home from "./pages/Home";
import About from "./pages/About";
import Auth from "./pages/Auth";
import Checkout from "./pages/Checkout";
import ProductDetails from "./pages/ProductDetails";
import OrderConfirmation from "./pages/OrderConfirmation";
import Navbar from "./components/Navbar";
import AuthProvider, { useAuth } from "./context/AuthContext";
import CartProvider from "./context/CartContext";
import "./App.css";
import Admin from "./pages/Admin";
import AdminOrdersPage from "./pages/AdminOrdersPage";
import FavoritesProvider from "./context/FavoritesContext";
import AdminSessionProvider from "./context/AdminSessionContext";
import Favorites from "./pages/Favorites";
import { useAdminSession } from "./context/AdminSessionContext";
import Cart from "./pages/Cart";
import MyOrders from "./pages/MyOrders";

function ShopperOnly({ children }) {
  const { adminSession, isCheckingAdmin } = useAdminSession();

  if (isCheckingAdmin) {
    return <p role="status">Checking session...</p>;
  }

  if (adminSession) {
    return <Navigate to="/admin" replace />;
  }

  return children;
}

function CustomerCheckoutOnly({ children, returnTo = "/checkout" }) {
  const { user, isAuthLoading } = useAuth();
  const { adminSession, isCheckingAdmin } = useAdminSession();

  if (isAuthLoading || isCheckingAdmin) {
    return <p role="status">Checking your session...</p>;
  }

  if (adminSession) {
    return <Navigate to="/admin" replace />;
  }

  if (!user || user.role !== "CUSTOMER") {
    return (
      <Navigate
        to={`/auth?mode=login&next=${encodeURIComponent(returnTo)}`}
        replace
      />
    );
  }

  return children;
}

function App() {
  return (
    <AuthProvider>
      <AdminSessionProvider>
        <FavoritesProvider>
          <CartProvider>
            <div className="app">
              <Navbar />

              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/auth" element={<Auth />} />
                <Route path="/product/:id" element={<ProductDetails />} />

                <Route
                  path="/my-orders"
                  element={
                    <CustomerCheckoutOnly returnTo="/my-orders">
                      <MyOrders />
                    </CustomerCheckoutOnly>
                  }
                />

                <Route
                  path="/checkout"
                  element={
                    <CustomerCheckoutOnly>
                      <Checkout />
                    </CustomerCheckoutOnly>
                  }
                />

                <Route
                  path="/favorites"
                  element={
                    <ShopperOnly>
                      <Favorites />
                    </ShopperOnly>
                  }
                />
                <Route
                  path="/cart"
                  element={
                    <ShopperOnly>
                      <Cart />
                    </ShopperOnly>
                  }
                />
                <Route
                  path="/order-confirmation"
                  element={<OrderConfirmation />}
                />
                <Route path="*" element={<h1>Page not found</h1>} />
                <Route path="/admin" element={<Admin />} />
                <Route path="/admin/orders" element={<AdminOrdersPage />} />
              </Routes>
            </div>
          </CartProvider>
        </FavoritesProvider>
      </AdminSessionProvider>
    </AuthProvider>
  );
}

export default App;
