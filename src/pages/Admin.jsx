
import { useEffect, useRef, useState } from "react";
import "./Admin.css";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

export default function Admin() {
  const [admin, setAdmin] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Product list.
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState("");

  // Create / Edit form.
  // 0 = new product, positive ID = edit, null = closed.
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const editorRef = useRef(null);

  // Image uploading.
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const imageInputRef = useRef(null);

  // Archive / Restore.
  const [changingArchiveId, setChangingArchiveId] = useState(null);

  // Check for an existing admin session.
  useEffect(() => {
    let active = true;

    async function checkSession() {
      try {
        const response = await fetch("/api/admin/me", {
          credentials: "include",
        });

        if (!active) return;

        if (response.ok) {
          const data = await response.json();

          if (active) {
            setAdmin(data);
          }
        } else if (response.status !== 401) {
          setError("Could not verify the admin session.");
        }
      } catch {
        if (active) {
          setError("Could not connect to the server.");
        }
      } finally {
        if (active) {
          setCheckingSession(false);
        }
      }
    }

    checkSession();

    return () => {
      active = false;
    };
  }, []);

  // Load products for authenticated administrators.
  useEffect(() => {
    if (!admin) return;

    const controller = new AbortController();

    async function loadProducts() {
      setLoadingProducts(true);
      setProductsError("");

      try {
        const response = await fetch("/api/admin/products", {
          credentials: "include",
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("Could not load jewelry products.");
        }

        const data = await response.json();

        if (!controller.signal.aborted) {
          setProducts(data);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setProductsError(err.message);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingProducts(false);
        }
      }
    }

    loadProducts();

    return () => controller.abort();
  }, [admin]);

  // Scroll to the product editor when it opens.
  useEffect(() => {
    if (editingId !== null) {
      editorRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }
  }, [editingId]);

  // Create a temporary preview for a selected local image.
  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);

    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [imageFile]);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Admin login failed.");
      }

      setAdmin(data);
      setPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    setError("");

    try {
      const response = await fetch("/api/admin/logout", {
        method: "POST",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Logout failed.");
      }

      setAdmin(null);
      setProducts([]);
      setEditingId(null);
      setEditForm(null);
      setImageFile(null);
      setEmail("");
      setPassword("");
      setEditError("");
      setUploadError("");
      setSuccessMessage("");
      setProductsError("");
    } catch (err) {
      setError(err.message);
    }
  }

  function resetImageSelection() {
    setImageFile(null);
    setUploadError("");

    if (imageInputRef.current) {
      imageInputRef.current.value = "";
    }
  }

  function startCreating() {
    resetImageSelection();

    setEditingId(0);
    setEditForm({
      name: "",
      price: "",
      requiresSize: false,
      category: "",
      image: "",
      description: "",
    });

    setEditError("");
    setSuccessMessage("");
  }

  function startEditing(product) {
    resetImageSelection();

    setEditingId(product.id);
    setEditForm({
      name: product.name,
      price: String(product.price),
      requiresSize: product.requiresSize,
      category: product.category,
      image: product.image,
      description: product.description,
    });

    setEditError("");
    setSuccessMessage("");
  }

  function handleEditChange(event) {
    const { name, value, type, checked } = event.target;

    setEditForm((current) => ({
      ...current,
      [name]: type === "checkbox" ? checked : value,
    }));
  }

  function cancelEditing() {
    resetImageSelection();
    setEditingId(null);
    setEditForm(null);
    setEditError("");
  }

  // Choose and validate one photograph from the computer.
  function handleImageSelection(event) {
    const file = event.target.files?.[0];

    setImageFile(null);
    setUploadError("");

    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setUploadError("Choose a JPG, PNG, or WebP photograph.");
      event.target.value = "";
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setUploadError("The photograph must be 8 MB or smaller.");
      event.target.value = "";
      return;
    }

    setImageFile(file);
    setEditError("");
  }

  // Upload the selected file to Cloudinary.
  async function handleImageUpload() {
    if (!imageFile || !editForm) return;

    setUploading(true);
    setUploadError("");
    setSuccessMessage("");

    try {
      const formData = new FormData();
      formData.append("image", imageFile);

      const response = await fetch("/api/admin/images/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setAdmin(null);
          setError(
            "Your admin session has expired. Please log in again."
          );
        }

        throw new Error(data.error || "Image upload failed.");
      }

      // The Cloudinary URL becomes the product's image field.
      setEditForm((current) =>
        current
          ? { ...current, image: data.imageUrl }
          : current
      );

      resetImageSelection();

      setSuccessMessage(
        "Photograph uploaded to Cloudinary. " +
        "Save the product to apply the new image."
      );
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  // Create or edit a product.
  async function handleSaveProduct(event) {
    event.preventDefault();

    if (editingId === null || !editForm) return;

    // Prevent saving an image selection that hasn't uploaded.
    if (imageFile) {
      setEditError(
        "Please upload the selected photograph before saving."
      );
      return;
    }
    if (!editForm.image.trim()) {
  setEditError(
    "Please upload a product photograph before saving."
  );
  return;
}

    setSaving(true);
    setEditError("");
    setSuccessMessage("");

    const creating = editingId === 0;

    try {
      const productData = {
        ...editForm,
        price: Number(editForm.price),
      };

      const response = await fetch(
        creating
          ? "/api/admin/products"
          : `/api/admin/products/${editingId}`,
        {
          method: creating ? "POST" : "PUT",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(productData),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setAdmin(null);
          setError(
            "Your admin session has expired. Please log in again."
          );
        }

        throw new Error(
          data.error ||
          (creating
            ? "Could not create product."
            : "Could not update product.")
        );
      }

      setProducts((current) =>
        creating
          ? [...current, { ...data, images: [] }]
          : current.map((product) =>
              product.id === editingId
                ? { ...product, ...data }
                : product
            )
      );

      setSuccessMessage(
        `${data.name} ${
          creating ? "created" : "updated"
        } successfully.`
      );

      setEditingId(null);
      setEditForm(null);
      resetImageSelection();
    } catch (err) {
      setEditError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // Archive or restore without permanently deleting data.
  async function handleArchiveChange(product) {
    const shouldArchive = !product.deletedAt;

    if (shouldArchive) {
      const confirmed = window.confirm(
        `Archive "${product.name}"?\n\n` +
        "The product will disappear from the shop, " +
        "but you can restore it later."
      );

      if (!confirmed) return;
    }

    setChangingArchiveId(product.id);
    setSuccessMessage("");
    setProductsError("");

    try {
      const response = await fetch(
        `/api/admin/products/${product.id}/archive`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            archived: shouldArchive,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setAdmin(null);
          setError(
            "Your admin session has expired. Please log in again."
          );
        }

        throw new Error(
          data.error || "Could not change product status."
        );
      }

      setProducts((current) =>
        current.map((item) =>
          item.id === product.id
            ? { ...item, ...data }
            : item
        )
      );

      setSuccessMessage(
        `${data.name} ${
          shouldArchive ? "archived" : "restored"
        } successfully.`
      );
    } catch (err) {
      setProductsError(err.message);
    } finally {
      setChangingArchiveId(null);
    }
  }

  if (checkingSession) {
    return (
      <main className="admin-page">
        <p>Checking administrator session...</p>
      </main>
    );
  }

  if (admin) {
    const archivedCount = products.filter(
      (product) => Boolean(product.deletedAt)
    ).length;

    return (
      <main className="admin-page admin-dashboard">
        <h1>Jewelry Management</h1>

        <div className="admin-dashboard-header">
          <p>Welcome to NOA Fine Jewelry.</p>

          <button type="button" onClick={handleLogout}>
            Log Out
          </button>
        </div>

        {successMessage && (
          <p className="admin-success" role="status">
            {successMessage}
          </p>
        )}

        {/* Create / Edit product form */}
        {editingId !== null && editForm && (
          <section className="admin-editor" ref={editorRef}>
            <h2>
              {editingId === 0
                ? "Add New Product"
                : `Edit Product #${editingId}`}
            </h2>

            <form
              className="admin-edit-form"
              onSubmit={handleSaveProduct}
            >
              <div className="admin-edit-fields">
                <div>
                  <label htmlFor="edit-name">
                    Product Name
                  </label>
                  <input
                    id="edit-name"
                    name="name"
                    value={editForm.name}
                    onChange={handleEditChange}
                    maxLength={120}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="edit-price">
                    Price
                  </label>
                  <input
                    id="edit-price"
                    name="price"
                    type="number"
                    min="1"
                    max="100000000"
                    step="1"
                    value={editForm.price}
                    onChange={handleEditChange}
                    required
                  />
                </div>

                <div>
                  <label htmlFor="edit-category">
                    Category
                  </label>
                  <input
                    id="edit-category"
                    name="category"
                    value={editForm.category}
                    onChange={handleEditChange}
                    maxLength={80}
                    required
                  />
                </div>

               {/* Upload a photograph from the computer */}
                <div className="admin-full-width admin-photo-upload">
                  <label htmlFor="admin-photo">
                    Upload Jewelry Photograph
                  </label>

                  <input
                    id="admin-photo"
                    ref={imageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageSelection}
                    disabled={uploading}
                  />

                  <p className="admin-upload-hint">
                    Choose one JPG, PNG, or WebP image,
                    maximum 8 MB.
                  </p>

                  {(imagePreview || editForm.image) && (
                    <div className="admin-photo-preview">
                      <img
                        src={imagePreview || editForm.image}
                        alt={
                          imagePreview
                            ? "Selected photograph preview"
                            : "Primary product image"
                        }
                      />

                      <span>
                        {imagePreview
                          ? "Selected photo — not uploaded yet"
                          : "Current primary image"}
                      </span>
                    </div>
                  )}

                  {imageFile && (
                    <button
                      type="button"
                      className="admin-upload-button"
                      onClick={handleImageUpload}
                      disabled={uploading || saving}
                    >
                      {uploading
                        ? "Uploading..."
                        : "Upload Photo to Cloudinary"}
                    </button>
                  )}

                  {uploadError && (
                    <p role="alert">{uploadError}</p>
                  )}
                </div>

                <div className="admin-full-width">
                  <label htmlFor="edit-description">
                    Description
                  </label>
                  <textarea
                    id="edit-description"
                    name="description"
                    value={editForm.description}
                    onChange={handleEditChange}
                    maxLength={5000}
                    rows={5}
                    required
                  />
                </div>

                <div className="admin-full-width">
                  <label className="admin-checkbox-line">
                    <input
                      type="checkbox"
                      name="requiresSize"
                      checked={editForm.requiresSize}
                      onChange={handleEditChange}
                    />
                    Product requires a size selection
                  </label>
                </div>
              </div>

              {editError && (
                <p role="alert">{editError}</p>
              )}

              <div className="admin-edit-actions">
                <button
                  type="submit"
                  disabled={saving || uploading}
                >
                  {saving
                    ? "Saving..."
                    : editingId === 0
                      ? "Create Product"
                      : "Save Changes"}
                </button>

                <button
                  type="button"
                  className="admin-cancel-button"
                  onClick={cancelEditing}
                  disabled={saving || uploading}
                >
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}

        {/* Jewelry catalog */}
        <section className="admin-products">
          <div className="admin-products-toolbar">
            <h2>Products ({products.length})</h2>

            <button
              type="button"
              onClick={startCreating}
              disabled={
                saving ||
                uploading ||
                changingArchiveId !== null
              }
            >
              + Add New Product
            </button>
          </div>

          {archivedCount > 0 && (
            <p className="admin-archive-count">
              {archivedCount} archived product
              {archivedCount !== 1 ? "s" : ""} —
              hidden from the customer shop.
            </p>
          )}

          {loadingProducts && <p>Loading jewelry...</p>}

          {productsError && (
            <p role="alert">{productsError}</p>
          )}

          {!loadingProducts &&
            !productsError &&
            products.length === 0 && (
              <p>No products found.</p>
            )}

          <div className="admin-products-grid">
            {products.map((product) => {
              const firstImage = product.images?.[0];
              const imagePath =
                firstImage?.imagePath || product.image;
              const isArchived = Boolean(product.deletedAt);

              return (
                <article
                  className={
                    "admin-product-card" +
                    (isArchived ? " is-archived" : "")
                  }
                  key={product.id}
                >
                  {imagePath ? (
                    <img
                      src={imagePath}
                      alt={
                        firstImage?.altText || product.name
                      }
                      className="admin-product-image"
                    />
                  ) : (
                    <div className="admin-product-image admin-no-image">
                      No image
                    </div>
                  )}

                  <div className="admin-product-info">
                    {isArchived && (
                      <span className="admin-archive-badge">
                        Archived — Hidden from Shop
                      </span>
                    )}

                    <h3>{product.name}</h3>
                    <p>{product.category}</p>
                    <p>Price: {product.price}</p>
                    <span>Product ID: {product.id}</span>

                    <button
                      type="button"
                      className="admin-edit-button"
                      onClick={() => startEditing(product)}
                      disabled={
                        saving ||
                        uploading ||
                        changingArchiveId !== null
                      }
                    >
                      Edit Product
                    </button>

                    <button
                      type="button"
                      className={
                        isArchived
                          ? "admin-archive-button restore"
                          : "admin-archive-button"
                      }
                      onClick={() =>
                        handleArchiveChange(product)
                      }
                      disabled={
                        saving ||
                        uploading ||
                        changingArchiveId !== null
                      }
                    >
                      {changingArchiveId === product.id
                        ? "Updating..."
                        : isArchived
                          ? "Restore Product"
                          : "Archive Product"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {error && <p role="alert">{error}</p>}
      </main>
    );
  }

  // Admin login screen.
  return (
    <main className="admin-page">
      <h1>NOA Fine Jewelry — Admin Login</h1>

      <form onSubmit={handleLogin}>
        <div>
          <label htmlFor="admin-email">
            Email
          </label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) =>
              setEmail(event.target.value)
            }
            required
          />
        </div>

        <div>
          <label htmlFor="admin-password">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) =>
              setPassword(event.target.value)
            }
            required
          />
        </div>

        <button type="submit" disabled={submitting}>
          {submitting ? "Signing in..." : "Admin Login"}
        </button>
      </form>

      {error && <p role="alert">{error}</p>}
    </main>
  );
}
