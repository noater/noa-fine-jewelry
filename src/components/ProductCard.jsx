
import { Link } from "react-router-dom";

const priceFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export default function ProductCard({ product }) {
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
    </article>
  );
}
