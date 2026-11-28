
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ProductCard from "../components/ProductCard";
import { useFavorites } from "../context/FavoritesContext";

export default function Favorites() {
  const {
    favoriteIds,
    isFavoritesLoading,
    favoritesError,
  } = useFavorites();

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadProducts() {
      try {
        const response = await fetch("/api/products", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Could not load jewelry products.");
        }

        const data = await response.json();

        if (!Array.isArray(data)) {
          throw new Error("Invalid product response.");
        }

        if (!controller.signal.aborted) {
          setProducts(data);
        }
      } catch {
        if (!controller.signal.aborted) {
          setProductsError(
            "Unable to load jewelry products. Please try again."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingProducts(false);
        }
      }
    }

    loadProducts();

    return () => controller.abort();
  }, []);

  const savedProducts = products.filter((product) =>
    favoriteIds.includes(product.id)
  );

  const loading = loadingProducts || isFavoritesLoading;

  return (
    <div className="page">
      <div className="container">
        <h1 className="page-title">My Favorites</h1>

        <p>
          Your favorite jewelry, saved together in one place.
        </p>

        {productsError && (
          <p role="alert">{productsError}</p>
        )}

        {favoritesError && (
          <p role="alert">{favoritesError}</p>
        )}

        {loading ? (
          <p role="status">Loading your favorites...</p>
        ) : productsError || favoritesError ? null : savedProducts.length === 0 ? (
          <div>
            <p>You haven't saved any jewelry yet.</p>

            <Link to="/" className="btn btn-primary">
              Explore the Collection
            </Link>
          </div>
        ) : (
          <>
            <p>
              {savedProducts.length} saved{" "}
              {savedProducts.length === 1
                ? "piece"
                : "pieces"}
            </p>

            <div className="product-grid">
              {savedProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
