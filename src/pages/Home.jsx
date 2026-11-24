
import { useState, useEffect } from "react";
import ProductCard from "../components/ProductCard";
import banner from "../assets/banner-spring.jpg";

const categories = [
  { label: "All", value: "all" },
  { label: "Wedding Rings", value: "wedding-rings" },
  { label: "Engagement Rings", value: "engagement-rings" },
  { label: "Signet Rings", value: "signet-rings" },
  { label: "Earrings", value: "earrings" },
  { label: "Necklaces", value: "necklaces" },
];

export default function Home() {
  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let currentController = null;

    async function loadProducts() {
      // Cancel an older request if a new refresh starts.
      currentController?.abort();

      const controller = new AbortController();
      currentController = controller;

      try {
        const response = await fetch("/api/products", {
          signal: controller.signal,
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error("Failed to fetch products");
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setProducts(data);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Error loading products:", err);
          setError(
            "Unable to update jewelry products. Please try again later."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    // Initial product loading.
    loadProducts();

    // Refresh when the customer returns to the browser tab.
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        loadProducts();
      }
    }

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    // Check for product changes every 60 seconds.
    const refreshInterval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadProducts();
      }
    }, 60000);

    // Clean up when leaving the Home page.
    return () => {
      clearInterval(refreshInterval);

      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );

      currentController?.abort();
    };
  }, []);

  const filteredProducts =
    selectedCategory === "all"
      ? products
      : products.filter(
          (product) => product.category === selectedCategory
        );

  return (
    <div className="page">
      <div className="shop-banner">
        <img
          src={banner}
          alt="Noa Fine Jewelry banner"
        />
      </div>

      <div className="home-hero">
        <h1 className="home-title">
          Welcome to Noa Fine Jewelry
        </h1>

        <p className="home-subtitle">
          Discover unique handmade gold jewelry
        </p>
      </div>

      <div className="container">
        <h2 className="page-title">
          Jewelry Collection
        </h2>

        <div className="category-filter">
          {categories.map((category) => (
            <button
              key={category.value}
              className={
                selectedCategory === category.value
                  ? "category-btn active"
                  : "category-btn"
              }
              onClick={() =>
                setSelectedCategory(category.value)
              }
            >
              {category.label}
            </button>
          ))}
        </div>

        {loading ? (
          <p role="status">
            Loading jewelry collection...
          </p>
        ) : (
          <>
            {error && (
              <p role="alert">{error}</p>
            )}

            <div className="product-grid">
              {filteredProducts.map((product) => (
                <ProductCard
                  product={product}
                  key={product.id}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
