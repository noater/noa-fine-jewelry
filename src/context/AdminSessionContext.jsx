
import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

const AdminSessionContext = createContext(null);

export default function AdminSessionProvider({ children }) {
  const [adminSession, setAdminSession] = useState(null);
  const [isCheckingAdmin, setIsCheckingAdmin] = useState(true);

  // Verify the administrator session on application startup.
  useEffect(() => {
    const controller = new AbortController();

    async function checkAdminSession() {
      try {
        const response = await fetch("/api/admin/me", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          if (!controller.signal.aborted) {
            setAdminSession(null);
          }
          return;
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setAdminSession(data);
        }
      } catch {
        if (!controller.signal.aborted) {
          setAdminSession(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsCheckingAdmin(false);
        }
      }
    }

    checkAdminSession();

    return () => controller.abort();
  }, []);

  return (
    <AdminSessionContext.Provider
      value={{
        adminSession,
        setAdminSession,
        isCheckingAdmin,
      }}
    >
      {children}
    </AdminSessionContext.Provider>
  );
}

export function useAdminSession() {
  const context = useContext(AdminSessionContext);

  if (!context) {
    throw new Error(
      "useAdminSession must be used inside AdminSessionProvider"
    );
  }

  return context;
}
