"use strict";

const API_URL = "https://dummyjson.com/products?limit=0";
const CART_STORAGE_KEY = "shopsphere_cart_v1";

const state = {
  products: [],
  filteredProducts: [],
  cart: loadCartFromStorage(),
  filters: {
    search: "",
    category: "all",
    minPrice: null,
    maxPrice: null,
    sort: "default",
  },
  pagination: {
    currentPage: 1,
    perPage: 12,
  },
  isLoading: true,
  error: null,
  activeModalProduct: null,
  detailQty: 1,
  clearConfirmTimer: null,
  isClearArmed: false,
};

const el = {
  searchInput: document.getElementById("searchInput"),
  clearSearchBtn: document.getElementById("clearSearchBtn"),
  categorySelect: document.getElementById("categorySelect"),
  minPriceInput: document.getElementById("minPriceInput"),
  maxPriceInput: document.getElementById("maxPriceInput"),
  sortSelect: document.getElementById("sortSelect"),
  perPageSelect: document.getElementById("perPageSelect"),
  resetFiltersBtn: document.getElementById("resetFiltersBtn"),
  priceError: document.getElementById("priceError"),
  activeFilters: document.getElementById("activeFilters"),
  resultsCount: document.getElementById("resultsCount"),
  catalogTop: document.getElementById("catalogTop"),
  productsGrid: document.getElementById("productsGrid"),
  stateContainer: document.getElementById("stateContainer"),
  paginationNav: document.getElementById("paginationNav"),

  productModal: document.getElementById("productModal"),
  productModalClose: document.getElementById("productModalClose"),
  productModalBody: document.getElementById("productModalBody"),

  cartToggleBtn: document.getElementById("cartToggleBtn"),
  cartCountBadge: document.getElementById("cartCountBadge"),
  cartTotalHeader: document.getElementById("cartTotalHeader"),
  cartBackdrop: document.getElementById("cartBackdrop"),
  cartDrawer: document.getElementById("cartDrawer"),
  cartCloseBtn: document.getElementById("cartCloseBtn"),
  cartDrawerCount: document.getElementById("cartDrawerCount"),
  cartItemsList: document.getElementById("cartItemsList"),
  cartSummaryQty: document.getElementById("cartSummaryQty"),
  cartSummaryTotal: document.getElementById("cartSummaryTotal"),
  clearCartBtn: document.getElementById("clearCartBtn"),
  checkoutBtn: document.getElementById("checkoutBtn"),

  checkoutModal: document.getElementById("checkoutModal"),
  checkoutCloseBtn: document.getElementById("checkoutCloseBtn"),
  checkoutBody: document.getElementById("checkoutBody"),

  toastContainer: document.getElementById("toastContainer"),
};

const currencyFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return map[char];
  });
}

function safeImageUrl(url) {
  const value = String(url ?? "").trim();
  return /^https?:\/\//i.test(value) ? value : "";
}

function formatPrice(value) {
  return currencyFormatter.format(Number(value) || 0);
}

function formatCategory(slug) {
  return String(slug || "")
    .split("-")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function getOriginalPrice(price, discountPercentage) {
  const discount = Number(discountPercentage) || 0;
  if (discount <= 0 || discount >= 100) return null;
  return price / (1 - discount / 100);
}

function renderStarsMarkup(rating) {
  const numeric = Math.max(0, Math.min(5, Number(rating) || 0));
  const widthPct = (numeric / 5) * 100;
  return `
    <span class="stars" aria-hidden="true">
      <span class="stars-fill" style="width: ${widthPct.toFixed(1)}%"></span>
    </span>
  `;
}

function debounce(fn, delay = 250) {
  let timerId = null;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delay);
  };
}

function loadCartFromStorage() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCartToStorage() {
  try {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(state.cart));
  } catch {
    error("Failed to save cart to localStorage.");
  }
}

function showToast(message, type = "default") {
  const toast = document.createElement("div");
  toast.className = `toast ${type !== "default" ? `toast-${type}` : ""}`.trim();
  toast.textContent = message;
  el.toastContainer.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 2400);
}

function syncBodyScrollLock() {
  const isCartOpen = el.cartDrawer.classList.contains("open");
  const isProductOpen = !el.productModal.classList.contains("hidden");
  const isCheckoutOpen = !el.checkoutModal.classList.contains("hidden");
  document.body.classList.toggle("no-scroll", isCartOpen || isProductOpen || isCheckoutOpen);
}

async function fetchProducts() {
  state.isLoading = true;
  state.error = null;
  renderSkeletons();
  el.resultsCount.textContent = "Loading products...";

  try {
    const response = await fetch(API_URL);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    state.products = Array.isArray(data.products) ? data.products : [];
    syncCartWithFreshProducts();
    populateCategories();
    state.isLoading = false;
    applyFiltersAndRender(false);
    renderCart();
  } catch (err) {
    state.isLoading = false;
    state.error = err.message || "Unable to load products.";
    renderErrorState();
  }
}

function syncCartWithFreshProducts() {
  const productMap = new Map(state.products.map((p) => [p.id, p]));
  state.cart = state.cart
    .map((item) => {
      const fresh = productMap.get(item.id);
      if (!fresh || fresh.stock <= 0) return null;
      return {
        id: fresh.id,
        title: fresh.title,
        price: fresh.price,
        thumbnail: fresh.thumbnail,
        stock: fresh.stock,
        qty: Math.min(Math.max(1, Number(item.qty) || 1), fresh.stock),
      };
    })
    .filter(Boolean);
  saveCartToStorage();
}

function populateCategories() {
  const categories = [...new Set(state.products.map((p) => p.category))].sort((a, b) =>
    a.localeCompare(b)
  );

  const options = ['<option value="all">All Categories</option>'];
  for (const cat of categories) {
    options.push(
      `<option value="${escapeHTML(cat)}">${escapeHTML(formatCategory(cat))}</option>`
    );
  }
  el.categorySelect.innerHTML = options.join("");
}

function validatePriceInputs() {
  const { minPrice, maxPrice } = state.filters;
  el.minPriceInput.classList.remove("input-error");
  el.maxPriceInput.classList.remove("input-error");
  el.priceError.classList.add("hidden");
  el.priceError.textContent = "";

  if (minPrice !== null && minPrice < 0) {
    el.minPriceInput.classList.add("input-error");
    el.priceError.textContent = "Minimum price cannot be negative.";
    el.priceError.classList.remove("hidden");
    return false;
  }

  if (maxPrice !== null && maxPrice < 0) {
    el.maxPriceInput.classList.add("input-error");
    el.priceError.textContent = "Maximum price cannot be negative.";
    el.priceError.classList.remove("hidden");
    return false;
  }

  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    el.minPriceInput.classList.add("input-error");
    el.maxPriceInput.classList.add("input-error");
    el.priceError.textContent = "Minimum price cannot be greater than maximum price.";
    el.priceError.classList.remove("hidden");
    return false;
  }

  return true;
}

function computeFilteredProducts() {
  const query = state.filters.search.trim().toLowerCase();
  const { category, minPrice, maxPrice, sort } = state.filters;
  const priceValid = validatePriceInputs();

  const filtered = state.products.filter((product) => {
    if (category !== "all" && product.category !== category) {
      return false;
    }

    if (query) {
      const tags = Array.isArray(product.tags) ? product.tags.join(" ") : "";
      const haystack = `${product.title} ${product.description} ${product.category} ${product.brand || ""} ${tags}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }

    if (priceValid) {
      if (minPrice !== null && product.price < minPrice) return false;
      if (maxPrice !== null && product.price > maxPrice) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  switch (sort) {
    case "price-asc":
      sorted.sort((a, b) => a.price - b.price);
      break;
    case "price-desc":
      sorted.sort((a, b) => b.price - a.price);
      break;
    case "rating-desc":
      sorted.sort((a, b) => b.rating - a.rating);
      break;
    case "rating-asc":
      sorted.sort((a, b) => a.rating - b.rating);
      break;
    case "name-asc":
      sorted.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case "name-desc":
      sorted.sort((a, b) => b.title.localeCompare(a.title));
      break;
    default:
      break;
  }

  return sorted;
}

function applyFiltersAndRender(resetPage = true) {
  if (resetPage) {
    state.pagination.currentPage = 1;
  }

  state.filteredProducts = computeFilteredProducts();
  const totalPages = Math.max(
    1,
    Math.ceil(state.filteredProducts.length / state.pagination.perPage)
  );
  if (state.pagination.currentPage > totalPages) {
    state.pagination.currentPage = totalPages;
  }

  renderActiveFilterChips();
  renderProductsPage();
  renderPagination(totalPages);
}

function resetAllFilters() {
  state.filters = {
    search: "",
    category: "all",
    minPrice: null,
    maxPrice: null,
    sort: "default",
  };
  el.searchInput.value = "";
  el.clearSearchBtn.classList.add("hidden");
  el.categorySelect.value = "all";
  el.minPriceInput.value = "";
  el.maxPriceInput.value = "";
  el.sortSelect.value = "default";
  applyFiltersAndRender(true);
}

function renderActiveFilterChips() {
  const chips = [];
  const { search, category, minPrice, maxPrice, sort } = state.filters;

  if (search.trim()) {
    chips.push({ key: "search", label: `Search: "${search.trim()}"` });
  }
  if (category !== "all") {
    chips.push({ key: "category", label: formatCategory(category) });
  }
  if (minPrice !== null) {
    chips.push({ key: "minPrice", label: `Min: ${formatPrice(minPrice)}` });
  }
  if (maxPrice !== null) {
    chips.push({ key: "maxPrice", label: `Max: ${formatPrice(maxPrice)}` });
  }
  if (sort !== "default") {
    const selectedText = el.sortSelect.options[el.sortSelect.selectedIndex]?.text || sort;
    chips.push({ key: "sort", label: selectedText });
  }

  el.activeFilters.innerHTML = chips
    .map(
      (chip) => `
      <span class="filter-chip">
        ${escapeHTML(chip.label)}
        <button type="button" data-remove-filter="${escapeHTML(chip.key)}" aria-label="Remove ${escapeHTML(chip.label)}">&times;</button>
      </span>
    `
    )
    .join("");
}

function renderSkeletons() {
  el.stateContainer.classList.add("hidden");
  el.paginationNav.innerHTML = "";
  const cards = Array.from({ length: 8 }, () => `
    <div class="skeleton-card" aria-hidden="true">
      <div class="skeleton-box skeleton-img"></div>
      <div class="skeleton-body">
        <div class="skeleton-box skeleton-line short"></div>
        <div class="skeleton-box skeleton-line wide"></div>
        <div class="skeleton-box skeleton-line"></div>
        <div class="skeleton-box skeleton-line tall"></div>
      </div>
    </div>
  `).join("");
  el.productsGrid.innerHTML = cards;
}

function renderErrorState() {
  el.productsGrid.innerHTML = "";
  el.paginationNav.innerHTML = "";
  el.resultsCount.textContent = "Failed to load products";
  el.stateContainer.classList.remove("hidden");
  el.stateContainer.innerHTML = `
    <h3>Something went wrong</h3>
    <p>We couldn't fetch products from DummyJSON (${escapeHTML(state.error)}). Please check your connection and try again.</p>
    <button type="button" class="btn btn-primary" id="retryFetchBtn">Try Again</button>
  `;
  const retryBtn = document.getElementById("retryFetchBtn");
  if (retryBtn) {
    retryBtn.addEventListener("click", fetchProducts);
  }
}

function renderProductsPage() {
  const total = state.filteredProducts.length;

  if (total === 0) {
    el.productsGrid.innerHTML = "";
    el.resultsCount.textContent = "Showing 0 products";
    el.stateContainer.classList.remove("hidden");
    el.stateContainer.innerHTML = `
      <h3>No matching products found</h3>
      <p>Try adjusting your search keywords, category, or price range to see more items.</p>
      <button type="button" class="btn btn-primary" id="emptyResetBtn">Reset Filters</button>
    `;
    const emptyResetBtn = document.getElementById("emptyResetBtn");
    if (emptyResetBtn) {
      emptyResetBtn.addEventListener("click", resetAllFilters);
    }
    return;
  }

  el.stateContainer.classList.add("hidden");

  const { currentPage, perPage } = state.pagination;
  const startIndex = (currentPage - 1) * perPage;
  const endIndex = Math.min(startIndex + perPage, total);
  const pageItems = state.filteredProducts.slice(startIndex, endIndex);

  el.resultsCount.textContent = `Showing ${startIndex + 1}–${endIndex} of ${total} products`;

  el.productsGrid.innerHTML = pageItems
    .map((product) => {
      const discount = Math.round(Number(product.discountPercentage) || 0);
      const originalPrice = getOriginalPrice(product.price, product.discountPercentage);
      const outOfStock = (Number(product.stock) || 0) <= 0;
      const thumb = safeImageUrl(product.thumbnail);

      return `
        <article class="product-card" data-product-id="${product.id}">
          <div class="product-media" data-action="details" data-id="${product.id}" role="button" tabindex="0" aria-label="View details for ${escapeHTML(product.title)}">
            ${discount > 0 ? `<span class="discount-badge tabular">-${discount}%</span>` : ""}
            ${outOfStock ? `<span class="stock-badge">Out of stock</span>` : ""}
            <img src="${escapeHTML(thumb)}" alt="${escapeHTML(product.title)}" loading="lazy" />
          </div>

          <div class="product-body">
            <div class="product-meta-top">
              <span class="category-tag">${escapeHTML(formatCategory(product.category))}</span>
              <span class="rating-wrap tabular" aria-label="Rated ${Number(product.rating).toFixed(1)} out of 5">
                ${renderStarsMarkup(product.rating)}
                <span>${Number(product.rating).toFixed(1)}</span>
              </span>
            </div>

            <h3 class="product-title" title="${escapeHTML(product.title)}">${escapeHTML(product.title)}</h3>
            <p class="product-description">${escapeHTML(product.description)}</p>

            <div class="product-price-row tabular">
              <span class="price-current">${formatPrice(product.price)}</span>
              ${originalPrice ? `<span class="price-original">${formatPrice(originalPrice)}</span>` : ""}
            </div>

            <div class="product-actions">
              <button type="button" class="btn btn-secondary" data-action="details" data-id="${product.id}">
                Details
              </button>
              <button
                type="button"
                class="btn btn-primary"
                data-action="add"
                data-id="${product.id}"
                ${outOfStock ? "disabled" : ""}
              >
                ${outOfStock ? "Sold Out" : "Add to Cart"}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function buildPaginationPages(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages]
    .filter((page) => page >= 1 && page <= total)
    .sort((a, b) => a - b);

  const output = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
      output.push("...");
    }
    output.push(sorted[i]);
  }
  return output;
}

function renderPagination(totalPages) {
  if (state.filteredProducts.length === 0 || totalPages <= 1) {
    el.paginationNav.innerHTML = "";
    return;
  }

  const current = state.pagination.currentPage;
  const pageTokens = buildPaginationPages(current, totalPages);

  const buttons = [
    `<button type="button" class="page-btn" data-page="${current - 1}" ${current === 1 ? "disabled" : ""} aria-label="Previous page">&laquo; Prev</button>`,
  ];

  for (const token of pageTokens) {
    if (token === "...") {
      buttons.push(`<span class="page-ellipsis" aria-hidden="true">&hellip;</span>`);
    } else {
      buttons.push(
        `<button type="button" class="page-btn tabular ${token === current ? "active" : ""}" data-page="${token}" aria-current="${token === current ? "page" : "false"}">${token}</button>`
      );
    }
  }

  buttons.push(
    `<button type="button" class="page-btn" data-page="${current + 1}" ${current === totalPages ? "disabled" : ""} aria-label="Next page">Next &raquo;</button>`
  );

  el.paginationNav.innerHTML = buttons.join("");
}

function openProductModal(productId) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;

  state.activeModalProduct = product;
  state.detailQty = 1;

  const images = (Array.isArray(product.images) && product.images.length
    ? product.images
    : [product.thumbnail]
  )
    .map(safeImageUrl)
    .filter(Boolean);

  const mainImg = images[0] || safeImageUrl(product.thumbnail);
  const originalPrice = getOriginalPrice(product.price, product.discountPercentage);
  const savings = originalPrice ? originalPrice - product.price : 0;
  const stock = Number(product.stock) || 0;
  const reviews = Array.isArray(product.reviews) ? product.reviews : [];

  el.productModalBody.innerHTML = `
    <div class="detail-layout">
      <div>
        <div class="gallery-main">
          <img id="modalMainImage" src="${escapeHTML(mainImg)}" alt="${escapeHTML(product.title)}" />
        </div>
        ${
          images.length > 1
            ? `
            <div class="gallery-thumbs">
              ${images
                .map(
                  (url, index) => `
                  <button type="button" class="gallery-thumb ${index === 0 ? "active" : ""}" data-gallery-url="${escapeHTML(url)}" aria-label="Show image ${index + 1}">
                    <img src="${escapeHTML(url)}" alt="${escapeHTML(product.title)} thumbnail ${index + 1}" />
                  </button>
                `
                )
                .join("")}
            </div>
          `
            : ""
        }
      </div>

      <div class="detail-info">
        <span class="category-tag">${escapeHTML(formatCategory(product.category))}</span>
        <h2 id="modalProductTitle">${escapeHTML(product.title)}</h2>

        <div class="rating-wrap tabular">
          ${renderStarsMarkup(product.rating)}
          <span>${Number(product.rating).toFixed(2)} (${reviews.length} reviews)</span>
        </div>

        <div class="detail-price-box tabular">
          <span class="detail-price-current">${formatPrice(product.price)}</span>
          ${originalPrice ? `<span class="price-original">${formatPrice(originalPrice)}</span>` : ""}
          ${savings > 0 ? `<span class="savings-pill">Save ${formatPrice(savings)}</span>` : ""}
        </div>

        <p class="detail-desc">${escapeHTML(product.description)}</p>

        <div class="specs-grid">
          <div class="spec-item">
            <span>Brand</span>
            <strong>${escapeHTML(product.brand || "Unbranded")}</strong>
          </div>
          <div class="spec-item">
            <span>Availability</span>
            <strong>${escapeHTML(product.availabilityStatus || (stock > 0 ? `${stock} in stock` : "Out of stock"))}</strong>
          </div>
          <div class="spec-item">
            <span>SKU</span>
            <strong>${escapeHTML(product.sku || "N/A")}</strong>
          </div>
          <div class="spec-item">
            <span>Warranty</span>
            <strong>${escapeHTML(product.warrantyInformation || "Standard")}</strong>
          </div>
          <div class="spec-item">
            <span>Shipping</span>
            <strong>${escapeHTML(product.shippingInformation || "Standard Shipping")}</strong>
          </div>
          <div class="spec-item">
            <span>Returns</span>
            <strong>${escapeHTML(product.returnPolicy || "See policy")}</strong>
          </div>
        </div>

        <div class="detail-purchase-row">
          <div class="qty-stepper" aria-label="Select quantity">
            <button type="button" id="detailQtyMinus" ${stock <= 0 ? "disabled" : ""} aria-label="Decrease quantity">&minus;</button>
            <span id="detailQtyValue" class="tabular">1</span>
            <button type="button" id="detailQtyPlus" ${stock <= 1 ? "disabled" : ""} aria-label="Increase quantity">+</button>
          </div>
          <button
            type="button"
            id="modalAddToCartBtn"
            class="btn btn-primary"
            style="flex: 1; height: 40px;"
            ${stock <= 0 ? "disabled" : ""}
          >
            ${stock <= 0 ? "Out of Stock" : "Add to Cart"}
          </button>
        </div>
      </div>
    </div>

    ${
      reviews.length > 0
        ? `
        <div class="reviews-section">
          <h3>Customer Reviews (${reviews.length})</h3>
          <div class="reviews-list">
            ${reviews
              .map((rev) => {
                const dateText = rev.date
                  ? new Date(rev.date).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "short",
                      day: "numeric",
                    })
                  : "";
                return `
                  <article class="review-item">
                    <div class="review-header">
                      <strong>${escapeHTML(rev.reviewerName || "Customer")}</strong>
                      <span class="rating-wrap tabular">
                        ${renderStarsMarkup(rev.rating)}
                        <span>${Number(rev.rating).toFixed(1)}</span>
                      </span>
                    </div>
                    <p class="review-comment">${escapeHTML(rev.comment || "")}</p>
                    ${dateText ? `<span class="review-date">${escapeHTML(dateText)}</span>` : ""}
                  </article>
                `;
              })
              .join("")}
          </div>
        </div>
      `
        : ""
    }
  `;

  el.productModal.classList.remove("hidden");
  syncBodyScrollLock();
}

function closeProductModal() {
  el.productModal.classList.add("hidden");
  state.activeModalProduct = null;
  syncBodyScrollLock();
}

function getCartTotals() {
  return state.cart.reduce(
    (acc, item) => {
      acc.qty += item.qty;
      acc.price += item.price * item.qty;
      return acc;
    },
    { qty: 0, price: 0 }
  );
}

function addToCart(productId, quantity = 1, triggerButton = null) {
  const product = state.products.find((p) => p.id === productId);
  if (!product) return;

  const maxStock = Number(product.stock) || 0;
  if (maxStock <= 0) {
    showToast("This product is currently out of stock.", "error");
    return;
  }

  const existing = state.cart.find((item) => item.id === productId);
  if (existing) {
    if (existing.qty >= maxStock) {
      showToast(`Only ${maxStock} available in stock.`, "error");
      return;
    }
    existing.qty = Math.min(existing.qty + quantity, maxStock);
  } else {
    state.cart.push({
      id: product.id,
      title: product.title,
      price: product.price,
      thumbnail: product.thumbnail,
      stock: maxStock,
      qty: Math.min(quantity, maxStock),
    });
  }

  saveCartToStorage();
  renderCart();
  showToast(`Added "${product.title}" to cart.`, "success");

  if (triggerButton) {
    const originalText = triggerButton.textContent;
    triggerButton.textContent = "Added ✓";
    triggerButton.classList.remove("btn-primary");
    triggerButton.classList.add("btn-success");
    setTimeout(() => {
      triggerButton.textContent = originalText;
      triggerButton.classList.remove("btn-success");
      triggerButton.classList.add("btn-primary");
    }, 950);
  }
}

function updateCartItemQty(productId, delta) {
  const item = state.cart.find((entry) => entry.id === productId);
  if (!item) return;

  const nextQty = item.qty + delta;
  if (nextQty <= 0) {
    removeFromCart(productId);
    return;
  }

  if (nextQty > item.stock) {
    showToast(`Maximum stock reached (${item.stock}).`, "error");
    return;
  }

  item.qty = nextQty;
  saveCartToStorage();
  renderCart();
}

function removeFromCart(productId) {
  state.cart = state.cart.filter((item) => item.id !== productId);
  saveCartToStorage();
  renderCart();
}

function disarmClearCartButton() {
  clearTimeout(state.clearConfirmTimer);
  state.isClearArmed = false;
  el.clearCartBtn.textContent = "Clear Cart";
  el.clearCartBtn.classList.remove("btn-danger");
  el.clearCartBtn.classList.add("btn-outline-danger");
}

function handleClearCartClick() {
  if (state.cart.length === 0) return;

  if (!state.isClearArmed) {
    state.isClearArmed = true;
    el.clearCartBtn.textContent = "Confirm Clear?";
    el.clearCartBtn.classList.remove("btn-outline-danger");
    el.clearCartBtn.classList.add("btn-danger");
    state.clearConfirmTimer = setTimeout(disarmClearCartButton, 3500);
    return;
  }

  state.cart = [];
  saveCartToStorage();
  disarmClearCartButton();
  renderCart();
  showToast("Cart cleared.");
}

function renderCart() {
  const { qty, price } = getCartTotals();

  el.cartCountBadge.textContent = String(qty);
  el.cartDrawerCount.textContent = String(qty);
  el.cartTotalHeader.textContent = formatPrice(price);
  el.cartSummaryQty.textContent = `${qty} ${qty === 1 ? "item" : "items"}`;
  el.cartSummaryTotal.textContent = formatPrice(price);

  const hasItems = state.cart.length > 0;
  el.clearCartBtn.disabled = !hasItems;
  el.checkoutBtn.disabled = !hasItems;

  if (!hasItems) {
    disarmClearCartButton();
    el.cartItemsList.innerHTML = `
      <div class="cart-empty">
        <strong>Your cart is empty</strong>
        <p>Add products from the catalog to see them here.</p>
      </div>
    `;
    return;
  }

  el.cartItemsList.innerHTML = state.cart
    .map(
      (item) => `
      <div class="cart-item" data-cart-id="${item.id}">
        <img class="cart-item-img" src="${escapeHTML(safeImageUrl(item.thumbnail))}" alt="${escapeHTML(item.title)}" />
        <div class="cart-item-info">
          <div class="cart-item-top">
            <span class="cart-item-title" title="${escapeHTML(item.title)}">${escapeHTML(item.title)}</span>
            <button type="button" class="cart-remove-btn" data-cart-action="remove" data-id="${item.id}" aria-label="Remove ${escapeHTML(item.title)}">&times;</button>
          </div>
          <span class="cart-item-unit tabular">${formatPrice(item.price)} each</span>
          <div class="cart-item-bottom">
            <div class="qty-stepper">
              <button type="button" data-cart-action="dec" data-id="${item.id}" aria-label="Decrease quantity">&minus;</button>
              <span class="tabular">${item.qty}</span>
              <button type="button" data-cart-action="inc" data-id="${item.id}" ${item.qty >= item.stock ? "disabled" : ""} aria-label="Increase quantity">+</button>
            </div>
            <strong class="cart-item-subtotal tabular">${formatPrice(item.price * item.qty)}</strong>
          </div>
        </div>
      </div>
    `
    )
    .join("");
}

function openCartDrawer() {
  el.cartBackdrop.classList.remove("hidden");
  el.cartDrawer.classList.add("open");
  el.cartDrawer.setAttribute("aria-hidden", "false");
  el.cartToggleBtn.setAttribute("aria-expanded", "true");
  syncBodyScrollLock();
}

function closeCartDrawer() {
  el.cartBackdrop.classList.add("hidden");
  el.cartDrawer.classList.remove("open");
  el.cartDrawer.setAttribute("aria-hidden", "true");
  el.cartToggleBtn.setAttribute("aria-expanded", "false");
  disarmClearCartButton();
  syncBodyScrollLock();
}

function openCheckoutModal() {
  if (state.cart.length === 0) return;
  closeCartDrawer();

  const { qty, price } = getCartTotals();

  el.checkoutBody.innerHTML = `
    <div class="checkout-header">
      <h2 id="checkoutTitle">Order Summary</h2>
      <p style="color: var(--text-muted); font-size: 0.88rem;">Review your items before placing this demo order.</p>
    </div>

    <div class="checkout-items">
      ${state.cart
        .map(
          (item) => `
          <div class="checkout-row">
            <span>${escapeHTML(item.title)} <strong class="tabular">&times;${item.qty}</strong></span>
            <strong class="tabular">${formatPrice(item.price * item.qty)}</strong>
          </div>
        `
        )
        .join("")}
    </div>

    <div class="checkout-totals">
      <div class="cart-summary-row">
        <span>Total Quantity</span>
        <strong class="tabular">${qty} ${qty === 1 ? "item" : "items"}</strong>
      </div>
      <div class="cart-summary-row cart-summary-total">
        <span>Total Due</span>
        <strong class="tabular">${formatPrice(price)}</strong>
      </div>
    </div>

    <div style="display: flex; gap: 0.65rem;">
      <button type="button" id="cancelCheckoutBtn" class="btn btn-secondary" style="flex: 1;">Back</button>
      <button type="button" id="confirmOrderBtn" class="btn btn-primary" style="flex: 1.5;">Confirm Order</button>
    </div>
  `;

  el.checkoutModal.classList.remove("hidden");
  syncBodyScrollLock();
}

function confirmCheckoutOrder() {
  const { qty, price } = getCartTotals();
  const orderCode = `SS-${Date.now().toString(36).toUpperCase().slice(-6)}`;

  state.cart = [];
  saveCartToStorage();
  renderCart();

  el.checkoutBody.innerHTML = `
    <div class="order-success">
      <div class="order-success-badge" aria-hidden="true">✓</div>
      <h2 id="checkoutTitle">Order Confirmed!</h2>
      <p>
        Demo order <strong class="tabular">${escapeHTML(orderCode)}</strong> for
        <strong>${qty} ${qty === 1 ? "item" : "items"}</strong> (${formatPrice(price)}) has been recorded.
      </p>
      <button type="button" id="doneCheckoutBtn" class="btn btn-primary">Continue Shopping</button>
    </div>
  `;
}

function closeCheckoutModal() {
  el.checkoutModal.classList.add("hidden");
  syncBodyScrollLock();
}

function bindEvents() {
  const onSearchChange = debounce(() => {
    state.filters.search = el.searchInput.value;
    applyFiltersAndRender(true);
  }, 220);

  el.searchInput.addEventListener("input", () => {
    el.clearSearchBtn.classList.toggle("hidden", !el.searchInput.value);
    onSearchChange();
  });

  el.clearSearchBtn.addEventListener("click", () => {
    el.searchInput.value = "";
    el.clearSearchBtn.classList.add("hidden");
    state.filters.search = "";
    applyFiltersAndRender(true);
    el.searchInput.focus();
  });

  el.categorySelect.addEventListener("change", () => {
    state.filters.category = el.categorySelect.value;
    applyFiltersAndRender(true);
  });

  const handlePriceInput = () => {
    const minVal = el.minPriceInput.value.trim();
    const maxVal = el.maxPriceInput.value.trim();
    state.filters.minPrice = minVal === "" ? null : Number(minVal);
    state.filters.maxPrice = maxVal === "" ? null : Number(maxVal);
    applyFiltersAndRender(true);
  };

  el.minPriceInput.addEventListener("input", handlePriceInput);
  el.maxPriceInput.addEventListener("input", handlePriceInput);

  el.sortSelect.addEventListener("change", () => {
    state.filters.sort = el.sortSelect.value;
    applyFiltersAndRender(true);
  });

  el.perPageSelect.addEventListener("change", () => {
    state.pagination.perPage = Number(el.perPageSelect.value) || 12;
    applyFiltersAndRender(true);
  });

  el.resetFiltersBtn.addEventListener("click", resetAllFilters);

  el.activeFilters.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-remove-filter]");
    if (!btn) return;
    const key = btn.dataset.removeFilter;
    if (key === "search") {
      state.filters.search = "";
      el.searchInput.value = "";
      el.clearSearchBtn.classList.add("hidden");
    } else if (key === "category") {
      state.filters.category = "all";
      el.categorySelect.value = "all";
    } else if (key === "minPrice") {
      state.filters.minPrice = null;
      el.minPriceInput.value = "";
    } else if (key === "maxPrice") {
      state.filters.maxPrice = null;
      el.maxPriceInput.value = "";
    } else if (key === "sort") {
      state.filters.sort = "default";
      el.sortSelect.value = "default";
    }
    applyFiltersAndRender(true);
  });

  el.productsGrid.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-action]");
    if (!trigger) return;
    const id = Number(trigger.dataset.id);
    if (trigger.dataset.action === "details") {
      openProductModal(id);
    } else if (trigger.dataset.action === "add") {
      addToCart(id, 1, trigger);
    }
  });

  el.productsGrid.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const media = event.target.closest('.product-media[data-action="details"]');
    if (!media) return;
    event.preventDefault();
    openProductModal(Number(media.dataset.id));
  });

  el.paginationNav.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-page]");
    if (!btn || btn.disabled) return;
    const nextPage = Number(btn.dataset.page);
    const totalPages = Math.max(
      1,
      Math.ceil(state.filteredProducts.length / state.pagination.perPage)
    );
    if (nextPage < 1 || nextPage > totalPages || nextPage === state.pagination.currentPage) {
      return;
    }
    state.pagination.currentPage = nextPage;
    renderProductsPage();
    renderPagination(totalPages);
    el.catalogTop.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  el.productModalClose.addEventListener("click", closeProductModal);
  el.productModal.addEventListener("click", (event) => {
    if (event.target === el.productModal) {
      closeProductModal();
      return;
    }

    const thumbBtn = event.target.closest("[data-gallery-url]");
    if (thumbBtn) {
      const mainImg = document.getElementById("modalMainImage");
      if (mainImg) {
        mainImg.src = thumbBtn.dataset.galleryUrl;
      }
      el.productModalBody
        .querySelectorAll(".gallery-thumb")
        .forEach((node) => node.classList.remove("active"));
      thumbBtn.classList.add("active");
      return;
    }

    if (event.target.id === "detailQtyMinus" && state.activeModalProduct) {
      state.detailQty = Math.max(1, state.detailQty - 1);
      document.getElementById("detailQtyValue").textContent = String(state.detailQty);
      document.getElementById("detailQtyPlus").disabled =
        state.detailQty >= state.activeModalProduct.stock;
      return;
    }

    if (event.target.id === "detailQtyPlus" && state.activeModalProduct) {
      state.detailQty = Math.min(state.activeModalProduct.stock, state.detailQty + 1);
      document.getElementById("detailQtyValue").textContent = String(state.detailQty);
      document.getElementById("detailQtyPlus").disabled =
        state.detailQty >= state.activeModalProduct.stock;
      return;
    }

    if (event.target.id === "modalAddToCartBtn" && state.activeModalProduct) {
      addToCart(state.activeModalProduct.id, state.detailQty, event.target);
    }
  });

  el.cartToggleBtn.addEventListener("click", openCartDrawer);
  el.cartCloseBtn.addEventListener("click", closeCartDrawer);
  el.cartBackdrop.addEventListener("click", closeCartDrawer);
  el.clearCartBtn.addEventListener("click", handleClearCartClick);
  el.checkoutBtn.addEventListener("click", openCheckoutModal);

  el.cartItemsList.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-cart-action]");
    if (!btn) return;
    const id = Number(btn.dataset.id);
    const action = btn.dataset.cartAction;

    if (action === "inc") updateCartItemQty(id, 1);
    else if (action === "dec") updateCartItemQty(id, -1);
    else if (action === "remove") removeFromCart(id);
  });

  el.checkoutCloseBtn.addEventListener("click", closeCheckoutModal);
  el.checkoutModal.addEventListener("click", (event) => {
    if (event.target === el.checkoutModal || event.target.id === "cancelCheckoutBtn" || event.target.id === "doneCheckoutBtn") {
      closeCheckoutModal();
    } else if (event.target.id === "confirmOrderBtn") {
      confirmCheckoutOrder();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!el.checkoutModal.classList.contains("hidden")) closeCheckoutModal();
    else if (!el.productModal.classList.contains("hidden")) closeProductModal();
    else if (el.cartDrawer.classList.contains("open")) closeCartDrawer();
  });
}

bindEvents();
renderCart();
fetchProducts();