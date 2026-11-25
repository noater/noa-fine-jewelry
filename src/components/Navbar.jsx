
import { useState } from "react";
import { Link } from "react-router-dom";
import logo from "../assets/100px-logo.jpg";
import { useAuth } from "../context/AuthContext";

export default function Navbar() {
  const { user, logout, isAuthLoading } = useAuth();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  async function handleLogout() {
    setLogoutError("");
    setIsLoggingOut(true);

    try {
      const result = await logout();

      if (!result.success) {
        setLogoutError(
          result.error || "Could not log out. Please try again."
        );
      }
    } catch {
      setLogoutError("Could not log out. Please try again.");
    } finally {
      setIsLoggingOut(false);
    }
  }

  return (
    <nav className="navbar">
      <div className="navbar-container">
        <Link to="/" className="navbar-brand">
          <img
            src={logo}
            alt="NOA Fine Jewelry logo"
            className="navbar-logo"
          />
        </Link>

        <div className="navbar-links">
          <Link to="/" className="navbar-link">
            Home
          </Link>

          <Link to="/about" className="navbar-link">
            About
          </Link>

          <Link to="/checkout" className="navbar-link">
            Cart
          </Link>

          <Link to="/admin" className="navbar-link">
            Staff Login
          </Link>
        </div>

        <div className="navbar-auth">
          {isAuthLoading ? (
            <span className="navbar-greeting" role="status">
              Checking session...
            </span>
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
              <span className="navbar-greeting">
                Hello {user.email}
              </span>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleLogout}
                disabled={isLoggingOut}
              >
                {isLoggingOut ? "Logging out..." : "Logout"}
              </button>

              {logoutError && (
                <span className="form-error" role="alert">
                  {logoutError}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </nav>
  );
}
