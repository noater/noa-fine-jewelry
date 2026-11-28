
import { useState } from "react";
import { Link } from "react-router-dom";
import { useFavorites } from "../context/FavoritesContext";
import { useAdminSession } from "../context/AdminSessionContext";

const priceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export default function ProductCard({ product }) {
  const {
    favoriteIds,
    toggleFavorite,
    pendingProductIds,
    isFavoritesLoading,
  } = useFavorites();

  const [error, setError] = useState("");
  const { adminSession, isCheckingAdmin } = useAdminSession();

  const isFavorite = favoriteIds.includes(product.id);
  const isPending = pendingProductIds.includes(product.id);

  async function handleFavoriteClick() {
    setError("");

    const result = await toggleFavorite(product.id);

    if (!result.success) {
      setError(result.error || "Could not update favorite.");
    }
  }

  return (
    <article className="product-card">
      <Link
        to={`/product/${product.id}`}
        className="product-card-main-link"
      >
        <img
          className="product-card-image"
          src={product.image}
          alt={product.name}
          loading="lazy"
        />

        <div className="product-card-content">
          <h3 className="product-card-name">
            {product.name}
          </h3>

          <p className="product-card-price">
            {priceFormatter.format(product.price)}
          </p>
        </div>
      </Link>
{!isCheckingAdmin && !adminSession && (
      <button
        type="button"
        className={`product-card-favorite ${
          isFavorite ? "is-favorite" : ""
        }`}
        onClick={handleFavoriteClick}
        disabled={isFavoritesLoading || isPending}
        aria-label={
          isFavorite
            ? `Remove ${product.name} from favorites`
            : `Add ${product.name} to favorites`
        }
        aria-pressed={isFavorite}
        title={
          isFavorite
            ? "Remove from favorites"
            : "Save to favorites"
        }
      >
        <svg
          className="product-card-heart"
          viewBox="0 0 24 24"
          fill={isFavorite ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" />
        </svg>
      </button>
      )}

     {!adminSession && error && (
  <p className="product-card-error" role="alert">
    {error}
  </p>
)}
    </article>
  );
}
