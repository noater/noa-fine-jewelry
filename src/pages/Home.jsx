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
  const controller = new AbortController();

  async function loadProducts() {
    try {
      setLoading(true);
      setError("");

      const response = await fetch(
        "http://localhost:3000/api/products",
        { signal: controller.signal }
      );

      if (!response.ok) {
        throw new Error("Failed to fetch products");
      }

      const data = await response.json();
      setProducts(data);
    } catch (error) {
      if (error.name !== "AbortError") {
        console.error("Error loading products:", error);
        setError("Unable to load jewelry products. Please try again later.");
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  loadProducts();

  return () => controller.abort();
}, []);

 const filteredProducts =
    selectedCategory === "all"
      ? products
      : products.filter((product) => product.category === selectedCategory);

  return (
    <div className="page">
      <div className="shop-banner">
        <img src={banner} alt="Noa Fine Jewelry banner" />
      </div>

      <div className="home-hero">
        <h1 className="home-title">Welcome to Noa Fine Jewery </h1>
        <p className="home-subtitle">Discover unique handmade gold jewelry</p>
      </div>

      <div className="container">
        <h2 className="page-title">Jewelry Collection</h2>

        <div className="category-filter">
          {categories.map((category) => (
            <button
              key={category.value}
              className={
                selectedCategory === category.value
                  ? "category-btn active"
                  : "category-btn"
              }
              onClick={() => setSelectedCategory(category.value)}
            >
              {category.label}
            </button>
          ))}
        </div>

      
{loading ? (
  <p role="status">Loading jewelry collection...</p>
) : error ? (
  <p role="alert">{error}</p>
) : (
  <div className="product-grid">
    {filteredProducts.map((product) => (
      <ProductCard product={product} key={product.id} />
    ))}
  </div>
)}

      </div>
    </div>
  );
}