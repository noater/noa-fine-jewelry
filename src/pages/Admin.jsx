import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./Admin.css";
import { useAdminSession } from "../context/AdminSessionContext";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_GALLERY_IMAGES = 10;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function Admin() {
  const {
    adminSession: admin,
    setAdminSession: setAdmin,
    isCheckingAdmin: checkingSession,
  } = useAdminSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Product list.
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productsError, setProductsError] = useState("");

  // Create / Edit form: 0 = new product, positive ID = edit, null = closed.
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const editorRef = useRef(null);

  // First photograph for a new product.
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const imageInputRef = useRef(null);

  // Multiple photographs for an existing product.
  const [galleryImages, setGalleryImages] = useState([]);
  const [galleryFiles, setGalleryFiles] = useState([]);
  const [galleryBusy, setGalleryBusy] = useState(false);
  const [galleryError, setGalleryError] = useState("");
  const galleryInputRef = useRef(null);

  // Archive / Restore.
  const [changingArchiveId, setChangingArchiveId] = useState(null);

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
        if (!response.ok) throw new Error("Could not load jewelry products.");
        const data = await response.json();
        if (!controller.signal.aborted) setProducts(data);
      } catch (err) {
        if (!controller.signal.aborted) setProductsError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoadingProducts(false);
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

  // Local preview for the first photograph of a new product.
  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return;
    }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  function checkAdminResponse(response, data, fallback) {
    if (response.ok) return;
    if (response.status === 401 || response.status === 403) {
      setAdmin(null);
      setError(
        "Your admin session has expired or access was denied. Please log in again.",
      );
    }
    throw new Error(data.error || fallback);
  }

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Admin login failed.");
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
      if (!response.ok) throw new Error("Logout failed.");
      setAdmin(null);
      setProducts([]);
      setEditingId(null);
      setEditForm(null);
      setImageFile(null);
      setGalleryImages([]);
      setGalleryFiles([]);
      setEmail("");
      setPassword("");
      setEditError("");
      setUploadError("");
      setGalleryError("");
      setSuccessMessage("");
      setProductsError("");
    } catch (err) {
      setError(err.message);
    }
  }

  function resetImageSelection() {
    setImageFile(null);
    setUploadError("");
    if (imageInputRef.current) imageInputRef.current.value = "";
  }

  function resetGallerySelection() {
    setGalleryFiles([]);
    setGalleryError("");
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  }

  function startCreating() {
    resetImageSelection();
    resetGallerySelection();
    setGalleryImages([]);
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
    resetGallerySelection();
    const images = Array.isArray(product.images) ? product.images : [];
    setGalleryImages(images);
    setEditingId(product.id);
    setEditForm({
      name: product.name,
      price: String(product.price),
      requiresSize: product.requiresSize,
      category: product.category,
      // If gallery records exist, the first one is the real primary image.
      image: images[0]?.imagePath || product.image,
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
    resetGallerySelection();
    setGalleryImages([]);
    setEditingId(null);
    setEditForm(null);
    setEditError("");
  }

  // Choose the first photograph for a NEW product.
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

  // Shared upload helper; uploads the file but does not associate it with a product.
  async function uploadPhotoToCloudinary(file) {
    const formData = new FormData();
    formData.append("image", file);

    const response = await fetch("/api/admin/images/upload", {
      method: "POST",
      credentials: "include",
      body: formData,
    });
    const data = await response.json();
    checkAdminResponse(response, data, "Image upload failed.");
    if (!data.imageUrl) throw new Error("The image upload returned no URL.");
    return data.imageUrl;
  }

  // The first photo must be uploaded before a new product can be saved.
  async function handleImageUpload() {
    if (!imageFile || !editForm || editingId !== 0) return;
    setUploading(true);
    setUploadError("");
    setSuccessMessage("");

    try {
      const imageUrl = await uploadPhotoToCloudinary(imageFile);
      setEditForm((current) =>
        current ? { ...current, image: imageUrl } : current,
      );
      resetImageSelection();
      setSuccessMessage("Photograph uploaded. Create the product to save it.");
    } catch (err) {
      setUploadError(err.message);
    } finally {
      setUploading(false);
    }
  }

  // Select several additional photographs for an EXISTING product.
  function handleGallerySelection(event) {
    const files = Array.from(event.target.files || []);
    setGalleryFiles([]);
    setGalleryError("");
    if (files.length === 0) return;

    const invalidType = files.find(
      (file) => !ALLOWED_IMAGE_TYPES.includes(file.type),
    );
    if (invalidType) {
      setGalleryError(
        `"${invalidType.name}" is not a JPG, PNG, or WebP photograph.`,
      );
      event.target.value = "";
      return;
    }

    const tooLarge = files.find((file) => file.size > MAX_IMAGE_SIZE);
    if (tooLarge) {
      setGalleryError(`"${tooLarge.name}" is larger than 8 MB.`);
      event.target.value = "";
      return;
    }

    const currentCount = Math.max(galleryImages.length, 1);
    if (currentCount + files.length > MAX_GALLERY_IMAGES) {
      setGalleryError(
        `Up to ${MAX_GALLERY_IMAGES} photos per product. ` +
          `This product currently has ${currentCount}.`,
      );
      event.target.value = "";
      return;
    }

    setGalleryFiles(files);
  }

  // Synchronize server-returned gallery state with the editor and catalog.
  function applyUpdatedGalleryProduct(updatedProduct) {
    setProducts((current) =>
      current.map((product) =>
        product.id === updatedProduct.id
          ? { ...product, ...updatedProduct }
          : product,
      ),
    );
    setGalleryImages(updatedProduct.images || []);
    setEditForm((current) =>
      current ? { ...current, image: updatedProduct.image } : current,
    );
  }

  // Upload selected photos one by one and attach each to the product.
  async function handleGalleryUpload() {
    if (editingId === null || editingId === 0 || galleryFiles.length === 0)
      return;
    setGalleryBusy(true);
    setGalleryError("");
    setSuccessMessage("");
    let added = 0;

    try {
      for (const file of galleryFiles) {
        const imageUrl = await uploadPhotoToCloudinary(file);
        const response = await fetch(
          `/api/admin/products/${editingId}/images`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ imageUrl }),
          },
        );
        const data = await response.json();
        checkAdminResponse(
          response,
          data,
          `Could not add "${file.name}" to the product.`,
        );
        applyUpdatedGalleryProduct(data);
        added += 1;
      }

      resetGallerySelection();
      setSuccessMessage(
        `${added} photograph${added === 1 ? "" : "s"} added to the gallery and saved.`,
      );
    } catch (err) {
      // Earlier photos in the batch may already have been saved.
      // Clear the selection to prevent accidentally uploading duplicates.
      setGalleryFiles([]);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      setGalleryError(
        `${err.message} ${added > 0 ? `${added} photograph(s) were saved before the error. ` : ""}` +
          "Check the gallery before selecting files again.",
      );
    } finally {
      setGalleryBusy(false);
    }
  }

  async function saveGalleryOrder(imageIds) {
    if (editingId === null || editingId === 0) return;
    setGalleryBusy(true);
    setGalleryError("");
    setSuccessMessage("");

    try {
      const response = await fetch(
        `/api/admin/products/${editingId}/images/order`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageIds }),
        },
      );
      const data = await response.json();
      checkAdminResponse(response, data, "Could not reorder photographs.");
      applyUpdatedGalleryProduct(data);
      setSuccessMessage(
        "Photograph order saved. The first photo is now the primary image.",
      );
    } catch (err) {
      setGalleryError(err.message);
    } finally {
      setGalleryBusy(false);
    }
  }

  function moveGalleryImage(index, direction) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= galleryImages.length) return;
    const ids = galleryImages.map((image) => image.id);
    [ids[index], ids[nextIndex]] = [ids[nextIndex], ids[index]];
    saveGalleryOrder(ids);
  }

  function makeGalleryImagePrimary(imageId) {
    saveGalleryOrder([
      imageId,
      ...galleryImages
        .filter((image) => image.id !== imageId)
        .map((image) => image.id),
    ]);
  }

  async function removeGalleryImage(image) {
    if (galleryImages.length <= 1 || editingId === null || editingId === 0)
      return;
    const confirmed = window.confirm(
      `Remove this photograph from the product gallery?\n\n` +
        "The file will remain in Cloudinary, but it will no longer appear on this product.",
    );
    if (!confirmed) return;

    setGalleryBusy(true);
    setGalleryError("");
    setSuccessMessage("");

    try {
      const response = await fetch(
        `/api/admin/products/${editingId}/images/${image.id}`,
        { method: "DELETE", credentials: "include" },
      );
      const data = await response.json();
      checkAdminResponse(response, data, "Could not remove photograph.");
      applyUpdatedGalleryProduct(data);
      setSuccessMessage("Photograph removed from this product.");
    } catch (err) {
      setGalleryError(err.message);
    } finally {
      setGalleryBusy(false);
    }
  }

  // Create or edit a product.
  async function handleSaveProduct(event) {
    event.preventDefault();
    if (editingId === null || !editForm || galleryBusy) return;

    if (imageFile || galleryFiles.length > 0) {
      setEditError("Please upload your selected photograph(s) before saving.");
      return;
    }
    if (!editForm.image.trim()) {
      setEditError("Please upload a product photograph before saving.");
      return;
    }

    setSaving(true);
    setEditError("");
    setSuccessMessage("");
    const creating = editingId === 0;

    try {
      const productData = { ...editForm, price: Number(editForm.price) };
      const response = await fetch(
        creating ? "/api/admin/products" : `/api/admin/products/${editingId}`,
        {
          method: creating ? "POST" : "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(productData),
        },
      );
      const data = await response.json();
      checkAdminResponse(
        response,
        data,
        creating ? "Could not create product." : "Could not update product.",
      );

      if (creating) {
        // The create endpoint does not return its new ProductImage record.
        // Reload authoritative product data so gallery controls have real image IDs.
        try {
          const refreshResponse = await fetch("/api/admin/products", {
            credentials: "include",
          });
          if (!refreshResponse.ok) throw new Error("Refresh failed");
          setProducts(await refreshResponse.json());
        } catch {
          setProducts((current) => [...current, { ...data, images: [] }]);
        }
      } else {
        setProducts((current) =>
          current.map((product) =>
            product.id === editingId ? { ...product, ...data } : product,
          ),
        );
      }

      setSuccessMessage(
        `${data.name} ${creating ? "created" : "updated"} successfully.`,
      );
      setEditingId(null);
      setEditForm(null);
      setGalleryImages([]);
      resetGallerySelection();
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
          "The product will disappear from the shop, but you can restore it later.",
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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ archived: shouldArchive }),
        },
      );
      const data = await response.json();
      checkAdminResponse(response, data, "Could not change product status.");
      setProducts((current) =>
        current.map((item) =>
          item.id === product.id ? { ...item, ...data } : item,
        ),
      );
      setSuccessMessage(
        `${data.name} ${shouldArchive ? "archived" : "restored"} successfully.`,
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
    const archivedCount = products.filter((product) =>
      Boolean(product.deletedAt),
    ).length;
    const editorBusy = saving || uploading || galleryBusy;

    return (
      <main className="admin-page admin-dashboard">
        <h1>Jewelry Management</h1>

        <nav className="admin-dashboard-tabs" aria-label="Admin sections">
          <Link to="/admin" aria-current="page">
            Products
          </Link>
          <Link to="/admin/orders">Orders</Link>
        </nav>

        <div className="admin-dashboard-header">
          <p>Welcome to NOA Fine Jewelry.</p>
          <button type="button" onClick={handleLogout} disabled={editorBusy}>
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

            <form className="admin-edit-form" onSubmit={handleSaveProduct}>
              <div className="admin-edit-fields">
                <div>
                  <label htmlFor="edit-name">Product Name</label>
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
                  <label htmlFor="edit-price">Price</label>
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
                  <label htmlFor="edit-category">Category</label>
                  <input
                    id="edit-category"
                    name="category"
                    value={editForm.category}
                    onChange={handleEditChange}
                    maxLength={80}
                    required
                  />
                </div>

                {/* First photo for a new product. */}
                {editingId === 0 && (
                  <div className="admin-full-width admin-photo-upload">
                    <label htmlFor="admin-photo">
                      Upload First Jewelry Photograph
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
                      Choose one JPG, PNG, or WebP photo (maximum 8 MB). After
                      creating the product, edit it to add the rest of its
                      gallery.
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
                            ? "Selected — not uploaded yet"
                            : "Uploaded primary image"}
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
                    {uploadError && <p role="alert">{uploadError}</p>}
                  </div>
                )}

                {/* Gallery for an existing product. */}
                {editingId > 0 && (
                  <div className="admin-full-width admin-photo-upload admin-gallery-section">
                    <h3>Product Photo Gallery</h3>
                    <p className="admin-upload-hint">
                      The first photograph is shown as the main shop image.
                      Photo changes are saved immediately, separately from
                      product details.
                    </p>

                    {galleryImages.length > 0 ? (
                      <div className="admin-gallery-grid">
                        {galleryImages.map((image, index) => (
                          <div className="admin-gallery-item" key={image.id}>
                            <div className="admin-gallery-photo">
                              <img
                                src={image.imagePath}
                                alt={
                                  image.altText ||
                                  `${editForm.name} photograph ${index + 1}`
                                }
                              />
                              {index === 0 && (
                                <span className="admin-gallery-primary">
                                  Primary
                                </span>
                              )}
                            </div>
                            <div className="admin-gallery-controls">
                              <span className="admin-gallery-number">
                                Photo {index + 1}
                              </span>
                              {index > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    makeGalleryImagePrimary(image.id)
                                  }
                                  disabled={editorBusy}
                                >
                                  Make Primary
                                </button>
                              )}
                              <div className="admin-gallery-order-buttons">
                                <button
                                  type="button"
                                  aria-label={`Move photo ${index + 1} left`}
                                  onClick={() => moveGalleryImage(index, -1)}
                                  disabled={editorBusy || index === 0}
                                >
                                  ←
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Move photo ${index + 1} right`}
                                  onClick={() => moveGalleryImage(index, 1)}
                                  disabled={
                                    editorBusy ||
                                    index === galleryImages.length - 1
                                  }
                                >
                                  →
                                </button>
                              </div>
                              <button
                                type="button"
                                className="admin-gallery-remove"
                                onClick={() => removeGalleryImage(image)}
                                disabled={
                                  editorBusy || galleryImages.length <= 1
                                }
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : editForm.image ? (
                      <div className="admin-gallery-legacy">
                        <div className="admin-photo-preview">
                          <img
                            src={editForm.image}
                            alt="Current primary product photograph"
                          />
                          <span>Current photograph</span>
                        </div>
                        <p className="admin-upload-hint">
                          This older product does not yet have gallery records.
                          Adding a photograph will preserve this original image.
                        </p>
                      </div>
                    ) : (
                      <p>No photographs yet.</p>
                    )}

                    <label htmlFor="admin-gallery-files">
                      Add More Photographs
                    </label>
                    <input
                      id="admin-gallery-files"
                      ref={galleryInputRef}
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleGallerySelection}
                      disabled={editorBusy}
                    />
                    <p className="admin-upload-hint">
                      Select several JPG, PNG, or WebP photographs at once. Up
                      to {MAX_GALLERY_IMAGES} photographs total, maximum 8 MB
                      each.
                    </p>
                    {galleryFiles.length > 0 && (
                      <div className="admin-gallery-upload-queue">
                        <p>{galleryFiles.length} photograph(s) selected:</p>
                        <ul>
                          {galleryFiles.map((file, index) => (
                            <li key={`${file.name}-${index}`}>{file.name}</li>
                          ))}
                        </ul>
                        <button
                          type="button"
                          className="admin-upload-button"
                          onClick={handleGalleryUpload}
                          disabled={editorBusy}
                        >
                          {galleryBusy
                            ? "Uploading..."
                            : `Upload ${galleryFiles.length} Photograph(s)`}
                        </button>
                      </div>
                    )}
                    {galleryBusy && (
                      <p role="status">Saving photograph changes...</p>
                    )}
                    {galleryError && <p role="alert">{galleryError}</p>}
                    <p className="admin-upload-hint">
                      Removing a photo disconnects it from the product, but does
                      not delete its Cloudinary file. The final photograph
                      cannot be removed.
                    </p>
                  </div>
                )}

                <div className="admin-full-width">
                  <label htmlFor="edit-description">Description</label>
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

              {editError && <p role="alert">{editError}</p>}

              <div className="admin-edit-actions">
                <button type="submit" disabled={editorBusy}>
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
                  disabled={editorBusy}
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
              disabled={editorBusy || changingArchiveId !== null}
            >
              + Add New Product
            </button>
          </div>

          {archivedCount > 0 && (
            <p className="admin-archive-count">
              {archivedCount} archived product{archivedCount !== 1 ? "s" : ""} —
              hidden from the customer shop.
            </p>
          )}
          {loadingProducts && <p>Loading jewelry...</p>}
          {productsError && <p role="alert">{productsError}</p>}
          {!loadingProducts && !productsError && products.length === 0 && (
            <p>No products found.</p>
          )}

          <div className="admin-products-grid">
            {products.map((product) => {
              const firstImage = product.images?.[0];
              const imagePath = firstImage?.imagePath || product.image;
              const isArchived = Boolean(product.deletedAt);

              return (
                <article
                  className={
                    "admin-product-card" + (isArchived ? " is-archived" : "")
                  }
                  key={product.id}
                >
                  {imagePath ? (
                    <img
                      src={imagePath}
                      alt={firstImage?.altText || product.name}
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
                      disabled={editorBusy || changingArchiveId !== null}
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
                      onClick={() => handleArchiveChange(product)}
                      disabled={editorBusy || changingArchiveId !== null}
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

  // Administrator login screen.
  return (
    <main className="admin-page">
      <h1>NOA Fine Jewelry — Admin Login</h1>
      <form onSubmit={handleLogin}>
        <div>
          <label htmlFor="admin-email">Email</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="admin-password">Password</label>
          <input
            id="admin-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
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
