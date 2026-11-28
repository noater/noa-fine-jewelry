import { useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/100px-logo.jpg";
import { useAuth } from "../context/AuthContext";
import { useAdminSession } from "../context/AdminSessionContext";
import { useFavorites } from "../context/FavoritesContext";

export default function Navbar() {
  const { user, logout, isAuthLoading } = useAuth();
  const { adminSession, setAdminSession, isCheckingAdmin } = useAdminSession();
  const { favoriteIds } = useFavorites();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    setIsLoggingOut(true);

    try {
      if (adminSession) {
        const response = await fetch("/api/admin/logout", {
          method: "POST",
          credentials: "include",
        });

        if (!response.ok) {
          throw new Error("Could not log out administrator.");
        }

        setAdminSession(null);
      } else {
        const result = await logout();

        if (!result.success) {
          throw new Error(result.error || "Could not log out.");
        }
      }
    } catch (error) {
      setLogoutError(error.message || "Could not log out. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  const checkingSession = isAuthLoading || isCheckingAdmin;

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <Link to="/" className="navbar-brand">
          <img src={logo} alt="NOA Fine Jewelry logo" className="navbar-logo" />
        </Link>

        <div className="navbar-links">
          <Link to="/" className="navbar-link">
            Home
          </Link>

          <Link to="/about" className="navbar-link">
            About
          </Link>

          {!isCheckingAdmin && !adminSession && (
            <>
              <Link to="/favorites" className="navbar-link">
                Favorites
                {favoriteIds.length > 0 && ` (${favoriteIds.length})`}
              </Link>

              <Link to="/cart" className="navbar-link">
                Cart
              </Link>
              {!checkingSession && user?.role === "CUSTOMER" && (
                <Link to="/my-orders" className="navbar-link">
                  My Orders
                </Link>
              )}
            </>
          )}

          {!isCheckingAdmin && adminSession && (
            <Link to="/admin" className="navbar-link">
              Admin Dashboard
            </Link>
          )}
        </div>

        <div className="navbar-auth">
          {checkingSession ? (
            <span className="navbar-greeting" role="status">
              Checking session...
            </span>
          ) : adminSession ? (
            <div className="navbar-user">
              <span className="navbar-greeting">Administrator</span>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "Logging out..." : "Admin Logout"}
              </button>
            </div>
          ) : !user ? (
            <div className="navbar-auth-links">
              <Link to="/auth?mode=login" className="btn btn-secondary">
                Login
              </Link>

              <Link to="/auth?mode=signup" className="btn btn-primary">
                Signup
              </Link>
            </div>
          ) : (
            <div className="navbar-user">
              <span className="navbar-greeting">Hello {user.email}</span>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "Logging out..." : "Logout"}
              </button>
            </div>
          )}
        </div>

        {logoutError && (
          <span className="form-error" role="alert">
            {logoutError}
          </span>
        )}
      </div>
    </nav>
  );
}
