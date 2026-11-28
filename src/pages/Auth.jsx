import { useState } from "react";
import { useForm } from "react-hook-form";
import { useAuth } from "../context/AuthContext";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAdminSession } from "../context/AdminSessionContext";

export default function Auth() {
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("mode") === "login" ? "login" : "signup";
  const [error, setError] = useState(null);

  const { signUp, login } = useAuth();
  const { setAdminSession } = useAdminSession();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    reset,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm();

  async function onSubmit(data) {
    setError(null);

    try {
      const result =
        mode === "signup"
          ? await signUp(data.email, data.password)
          : await login(data.email, data.password);

      if (result.success) {
        if (mode === "login" && result.user?.role === "ADMIN") {
          setAdminSession(result.user);
          navigate("/admin", { replace: true });
        } else {
          setAdminSession(null);

          const requestedDestination = searchParams.get("next");

          // Only allow known internal destinations.
          const destination = ["/checkout", "/my-orders"].includes(
            requestedDestination,
          )
            ? requestedDestination
            : "/";

          navigate(destination, { replace: true });
        }
      } else {
        setError(result.error || "Authentication failed. Please try again.");
      }
    } catch {
      setError("Could not connect to the server. Please try again.");
    }
  }

  function changeMode(nextMode) {
    setSearchParams((current) => {
      const updated = new URLSearchParams(current);
      updated.set("mode", nextMode);
      return updated;
    });
    setError(null);
    clearErrors();
    reset();
  }

  return (
    <div className="page">
      <div className="container">
        <div className="auth-container">
          <h1 className="page-title">
            {mode === "signup" ? "Sign Up" : "Login"}
          </h1>

          <form className="auth-form" onSubmit={handleSubmit(onSubmit)}>
            {error && (
              <div className="error-message" role="alert">
                {error}
              </div>
            )}

            <div className="form-group">
              <label className="form-label" htmlFor="email">
                Email
              </label>

              <input
                className="form-input"
                type="email"
                id="email"
                autoComplete="email"
                {...register("email", {
                  required: "Email is required",
                })}
              />

              {errors.email && (
                <span className="form-error">{errors.email.message}</span>
              )}
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="password">
                Password
              </label>

              <input
                className="form-input"
                type="password"
                id="password"
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                {...register("password", {
                  required: "Password is required",
                  validate: {
                    minimumLength: (value) =>
                      mode !== "signup" ||
                      value.length >= 12 ||
                      "Password must contain at least 12 characters",

                    maximumBytes: (value) =>
                      mode !== "signup" ||
                      new TextEncoder().encode(value).length <= 72 ||
                      "Password cannot exceed 72 UTF-8 bytes",
                  },
                })}
              />

              {errors.password && (
                <span className="form-error">{errors.password.message}</span>
              )}
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-large"
              disabled={isSubmitting}
            >
              {isSubmitting
                ? "Please wait..."
                : mode === "signup"
                  ? "Sign Up"
                  : "Login"}
            </button>
          </form>

          <div className="auth-switch">
            {mode === "signup" ? (
              <p>
                Already have an account?{" "}
                <button
                  type="button"
                  className="auth-link"
                  disabled={isSubmitting}
                  onClick={() => changeMode("login")}
                >
                  Login
                </button>
              </p>
            ) : (
              <p>
                Don't have an account?{" "}
                <button
                  type="button"
                  className="auth-link"
                  disabled={isSubmitting}
                  onClick={() => changeMode("signup")}
                >
                  Sign Up
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
