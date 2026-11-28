
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

export const AuthContext = createContext(null);

async function sendAuthRequest(endpoint, body) {
  const response = await fetch(`/api/auth/${endpoint}`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    return {
      success: false,
      error: data.error || "Authentication failed. Please try again.",
    };
  }

  return { success: true, data };
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const sessionVersion = useRef(0);

  // Restore an existing session when the website loads.
  useEffect(() => {
    const controller = new AbortController();
    const version = ++sessionVersion.current;

    async function restoreSession() {
      try {
        // Remove credentials saved by the previous insecure system.
        // This does NOT remove the shopping cart.
        localStorage.removeItem("users");
        localStorage.removeItem("currentUserEmail");

        const response = await fetch("/api/auth/me", {
          method: "GET",
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (sessionVersion.current !== version) return;

        if (response.ok && data.user?.role === "CUSTOMER") {
          setUser(data.user);
        } else {
          setUser(null);
        }
      } catch (error) {
        if (
          error.name !== "AbortError" &&
          sessionVersion.current === version
        ) {
          setUser(null);
        }
      } finally {
        if (sessionVersion.current === version) {
          setIsAuthLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      controller.abort();
      sessionVersion.current += 1;
    };
  }, []);

  async function login(email, password) {
    try {
      const result = await sendAuthRequest("login", {
        email,
        password,
      });

      if (!result.success) return result;

      const account = result.data.user;

if (
  !account ||
  !["CUSTOMER", "ADMIN"].includes(account.role)
) {
  return {
    success: false,
    error: "Invalid login response.",
  };
}

sessionVersion.current += 1;

setUser(account.role === "CUSTOMER" ? account : null);
setIsAuthLoading(false);

return {
  success: true,
  user: account,
};
    } catch {
      return {
        success: false,
        error: "Could not connect to the server. Please try again.",
      };
    }
  }

  async function signUp(email, password) {
    try {
      const result = await sendAuthRequest("register", {
        email,
        password,
      });

      if (!result.success) return result;

      // Registration creates the account.
      // Login then establishes the secure HttpOnly session.
      const loginResult = await login(email, password);

      if (!loginResult.success) {
        return {
          success: false,
          error:
            "Your account was created, but automatic login failed. Please log in.",
        };
      }

      return { success: true };
    } catch {
      return {
        success: false,
        error: "Could not connect to the server. Please try again.",
      };
    }
  }

  async function logout() {
    try {
      const result = await sendAuthRequest("logout", {});

      if (!result.success) return result;

      sessionVersion.current += 1;
      setUser(null);
      setIsAuthLoading(false);

      return { success: true };
    } catch {
      return {
        success: false,
        error: "Could not log out. Please try again.",
      };
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthLoading,
        signUp,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
