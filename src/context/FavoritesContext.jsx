
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { useAuth } from "./AuthContext";

const FavoritesContext = createContext(null);

const GUEST_FAVORITES_KEY =
  "noa-fine-jewelry-guest-favorites";

function readGuestFavorites() {
  try {
    const stored = JSON.parse(
      localStorage.getItem(GUEST_FAVORITES_KEY) || "[]"
    );

    if (!Array.isArray(stored)) return [];

    return [
      ...new Set(
        stored.filter(
          (id) => Number.isSafeInteger(id) && id > 0
        )
      ),
    ];
  } catch {
    return [];
  }
}

export default function FavoritesProvider({ children }) {
  const { user, isAuthLoading } = useAuth();

  const customerId =
    user?.role === "CUSTOMER" ? user.id : null;

  const [guestFavorites, setGuestFavorites] =
    useState(readGuestFavorites);

  const [customerFavorites, setCustomerFavorites] = useState({
    userId: null,
    productIds: [],
  });

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingProductIds, setPendingProductIds] = useState([]);

  const pendingRef = useRef(new Set());
  const generationRef = useRef(0);

  // Persist guest favorites separately from the shopping cart.
  useEffect(() => {
    try {
      localStorage.setItem(
        GUEST_FAVORITES_KEY,
        JSON.stringify(guestFavorites)
      );
    } catch {
      // Favorites remain available in memory if storage fails.
    }
  }, [guestFavorites]);

  // Load account favorites when the authenticated customer changes.
  useEffect(() => {
    const generation = ++generationRef.current;

    pendingRef.current.clear();
    setPendingProductIds([]);

    if (isAuthLoading) {
      setIsLoading(true);
      return;
    }

    if (customerId === null) {
      setIsLoading(false);
      setError("");
      return;
    }

    const controller = new AbortController();

    setIsLoading(true);
    setError("");

    setCustomerFavorites({
      userId: null,
      productIds: [],
    });

    async function loadFavorites() {
      try {
        const response = await fetch("/api/favorites", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Could not load favorites");
        }

        const data = await response.json();

        if (
          !Array.isArray(data.productIds) ||
          !data.productIds.every(
            (id) => Number.isSafeInteger(id) && id > 0
          )
        ) {
          throw new Error("Invalid favorites response");
        }

        if (
          !controller.signal.aborted &&
          generationRef.current === generation
        ) {
          setCustomerFavorites({
            userId: customerId,
            productIds: data.productIds,
          });
        }
      } catch {
        if (
          !controller.signal.aborted &&
          generationRef.current === generation
        ) {
          setError("Could not load your saved jewelry.");
        }
      } finally {
        if (
          !controller.signal.aborted &&
          generationRef.current === generation
        ) {
          setIsLoading(false);
        }
      }
    }

    loadFavorites();

    return () => controller.abort();
  }, [customerId, isAuthLoading]);

  const favoriteIds =
    customerId === null
      ? guestFavorites
      : customerFavorites.userId === customerId
        ? customerFavorites.productIds
        : [];

  async function toggleFavorite(productId) {
    if (!Number.isSafeInteger(productId) || productId <= 0) {
      return {
        success: false,
        error: "Invalid product.",
      };
    }

    if (isAuthLoading || isLoading) {
      return {
        success: false,
        error: "Favorites are still loading.",
      };
    }

    // Guests can save favorites without an account.
    if (customerId === null) {
      setGuestFavorites((previous) =>
        previous.includes(productId)
          ? previous.filter((id) => id !== productId)
          : [...previous, productId]
      );

      return { success: true };
    }

    // Never modify customer favorites before the account loads.
    if (customerFavorites.userId !== customerId) {
      return {
        success: false,
        error: "Could not load your account favorites.",
      };
    }

    // Prevent repeated requests for the same product.
    if (pendingRef.current.has(productId)) {
      return {
        success: false,
        error: "This favorite is already being updated.",
      };
    }

    const wasFavorite = favoriteIds.includes(productId);
    const generation = generationRef.current;

    pendingRef.current.add(productId);
    setPendingProductIds((previous) => [
      ...previous,
      productId,
    ]);

    setError("");

    try {
      const response = await fetch(
        wasFavorite
          ? `/api/favorites/${productId}`
          : "/api/favorites",
        {
          method: wasFavorite ? "DELETE" : "POST",
          credentials: "include",
          ...(wasFavorite
            ? {}
            : {
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({ productId }),
              }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || "Could not update favorite."
        );
      }

      // Ignore responses belonging to a previous login session.
      if (generationRef.current !== generation) {
        return {
          success: false,
          error: "The customer session changed.",
        };
      }

      setCustomerFavorites((previous) => {
        if (previous.userId !== customerId) {
          return previous;
        }

        return {
          ...previous,
          productIds: wasFavorite
            ? previous.productIds.filter(
                (id) => id !== productId
              )
            : [
                ...new Set([
                  ...previous.productIds,
                  productId,
                ]),
              ],
        };
      });

      return { success: true };
    } catch (err) {
      if (generationRef.current === generation) {
        setError(
          err.message || "Could not update favorite."
        );
      }

      return {
        success: false,
        error: err.message || "Could not update favorite.",
      };
    } finally {
      if (generationRef.current === generation) {
        pendingRef.current.delete(productId);

        setPendingProductIds((previous) =>
          previous.filter((id) => id !== productId)
        );
      }
    }
  }

  return (
    <FavoritesContext.Provider
      value={{
        favoriteIds,
        toggleFavorite,
        pendingProductIds,
        isFavoritesLoading: isAuthLoading || isLoading,
        favoritesError: error,
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites() {
  const context = useContext(FavoritesContext);

  if (!context) {
    throw new Error(
      "useFavorites must be used inside FavoritesProvider"
    );
  }

  return context;
}
