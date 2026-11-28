
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useCart } from "../context/CartContext";
import { useAdminSession } from "../context/AdminSessionContext";

const goldColors = ["Yellow Gold", "White Gold", "Rose Gold"];

const ringSizes = [
  4, 4.25, 4.5, 4.75, 5,
  5.25, 5.5, 5.75, 6, 6.25,
  6.5, 6.75, 7, 7.25, 7.5,
  7.75, 8, 8.25, 8.5, 8.75,
  9, 9.25, 9.5, 9.75, 10,
];

export default function ProductDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, isCartLoading, isCartBusy } = useCart();
  const { adminSession, isCheckingAdmin } = useAdminSession();

  // Product data and loading states
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Gallery selection
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  // Customer selections
  const [selectedGoldColor, setSelectedGoldColor] =
    useState("Yellow Gold");
  const [selectedSize, setSelectedSize] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const [addedSuccessfully, setAddedSuccessfully] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  // Load product information from the Express API
  useEffect(() => {
    const controller = new AbortController();

    async function loadProduct() {
      try {
        setLoading(true);
        setError("");
        setProduct(null);
        setSelectedImageIndex(0);

        const response = await fetch(
          "/api/products",
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error("Failed to fetch products");
        }

        const products = await response.json();

        const foundProduct = products.find(
          (product) => product.id === Number(id)
        );

        if (controller.signal.aborted) {
          return;
        }

        if (!foundProduct) {
          navigate("/", { replace: true });
          return;
        }

        setProduct(foundProduct);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error("Error loading product:", error);
          setError(
            "Unable to load this product. Please try again later."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadProduct();

    return () => controller.abort();
  }, [id, navigate]);

  // Add the selected jewelry to the cart

async function handleAddToCart() {
  if (
    !product ||
    adminSession ||
    isCheckingAdmin ||
    isCartLoading ||
    isCartBusy ||
    isAdding
  ) {
    return;
  }

  if (product.requiresSize && !selectedSize) {
    setAddError("Please choose a ring size.");
    return;
  }

  setIsAdding(true);
  setAddError("");
  setAddedSuccessfully(false);

  try {
    const result = await addToCart({
      id: product.id,
      goldColor: selectedGoldColor,
      size: product.requiresSize ? selectedSize : null,
    });

    if (!result.success) {
      setAddError(
        result.error || "Could not add this item to your cart."
      );
      return;
    }

    setAddedSuccessfully(true);
  } catch {
    setAddError(
      "Could not add this item to your cart. Please try again."
    );
  } finally {
    setIsAdding(false);
  }
}

  // Loading state
  if (loading) {
    return (
      <div className="page">
        <div className="container">
          <p role="status">Loading jewelry details...</p>
        </div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className="page">
        <div className="container">
          <p role="alert">{error}</p>
        </div>
      </div>
    );
  }


  // Use database gallery images when available.
  // Otherwise, fall back to the original product image.
  const storedImages = Array.isArray(product.images)
    ? product.images.filter(
        (image) =>
          typeof image.imagePath === "string" &&
          image.imagePath.trim() !== ""
      )
    : [];

  const galleryImages =
    storedImages.length > 0
      ? storedImages
      : [
          {
            id: "default",
            imagePath: product.image,
            altText: product.name,
          },
        ];

  const activeImage =
    galleryImages[selectedImageIndex] || galleryImages[0];

  return (
    <div className="page">
      <div className="container">
        <div className="product-detail">

          {/* Product image gallery */}
          <div className="product-detail-image">
            <img
              src={activeImage.imagePath}
              alt={activeImage.altText || product.name}
            />

            {/* Show thumbnails only when multiple images exist */}
            {galleryImages.length > 1 && (
              <div
                aria-label="Product photographs"
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "10px",
                  marginTop: "16px",
                  justifyContent: "center",
                }}
              >
                {galleryImages.map((image, index) => (
                  <button
                    key={image.id ?? index}
                    type="button"
                    onClick={() => setSelectedImageIndex(index)}
                    aria-label={`View photo ${index + 1} of ${galleryImages.length}`}
                    aria-pressed={selectedImageIndex === index}
                    style={{
                      padding: "3px",
                      border:
                        selectedImageIndex === index
                          ? "2px solid #8e6c56"
                          : "1px solid #cccccc",
                      borderRadius: "8px",
                      backgroundColor: "white",
                      cursor: "pointer",
                    }}
                  >
                    <img
                      src={image.imagePath}
                      alt=""
                      loading="lazy"
                      style={{
                        width: "64px",
                        height: "64px",
                        objectFit: "cover",
                        display: "block",
                        borderRadius: "4px",
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product information and shopping options */}
          <div className="product-detail-content">
            <h1 className="product-detail-name">
              {product.name}
            </h1>

            <p className="product-detail-price">
              ${product.price}
            </p>

            <div className="product-options">
              <div className="product-option-group">
                <h3 className="product-option-title">
                  14K Gold Color
                </h3>

                <div className="gold-color-options">
                  {goldColors.map((color) => (
                    <button
                      key={color}
                      type="button"
                      className={
                        selectedGoldColor === color
                          ? "gold-color-btn active"
                          : "gold-color-btn"
                      }
                      onClick={() => setSelectedGoldColor(color)}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>

              {product.requiresSize && (
                <div className="product-option-group">
                  <label
                    className="product-option-title"
                    htmlFor="ring-size"
                  >
                    US Ring Size
                  </label>

                  <select
                    id="ring-size"
                    className="size-select"
                    value={selectedSize}
                    onChange={(e) =>
                      setSelectedSize(e.target.value)
                    }
                  >
                    <option value="">Choose size</option>

                    {ringSizes.map((size) => (
                      <option key={size} value={size}>
                        US {size}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>


{!isCheckingAdmin && !adminSession && (
  <div className="product-detail-actions">
    <button
      type="button"
      className="btn btn-primary btn-large"
      onClick={handleAddToCart}
      disabled={isAdding || isCartLoading || isCartBusy}
    >
      {isAdding ? "Adding..." : "Add to Cart"}
    </button>

    {addError && (
      <p className="form-error" role="alert">
        {addError}
      </p>
    )}

    {addedSuccessfully && (
      <div className="product-added-confirmation" role="status">
        <p>Added to your cart!</p>

        <div className="product-added-links">
          <Link to="/" className="btn btn-secondary">
            Continue Shopping
          </Link>

          <Link to="/cart" className="btn btn-primary">
            View Cart
          </Link>
        </div>
      </div>
    )}
  </div>
)}


<div className="product-description-expandable">
  <h2 className="product-description-title">
    Product Description
  </h2>

  <p
    className={`product-detail-description ${
      descriptionExpanded ? "is-expanded" : "is-collapsed"
    }`}
  >
    {product.description}
  </p>

  <button
    type="button"
    className="product-description-toggle"
    onClick={() =>
      setDescriptionExpanded((current) => !current)
    }
    aria-expanded={descriptionExpanded}
  >
    {descriptionExpanded ? "Show less" : "Read more"}
  </button>
</div>


          </div>
        </div>
      </div>
    </div>
  );
}
