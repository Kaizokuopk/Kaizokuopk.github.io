const CONFIG = {
  // Paste your Google Sheet "Publish to web -> CSV" URL here to update 200+ items live (just like Touhou Store).
  // Leave blank to load from FALLBACK_JSON_URL (data/stock.json).
  SHEET_CSV_URL: "",
  FALLBACK_JSON_URL: "data/stock.json",
  DELIVERY_CHARGE: 350,
  ITEMS_PER_PAGE: 24,
  IG_HANDLE: "kaizokuo.pk",
  DEFAULT_CATEGORIES: ["Manga", "Figures", "Funko", "Merch", "Plushies"]
};

const PLACEHOLDER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0b1120"/>
          <stop offset="100%" stop-color="#042f2e"/>
        </linearGradient>
      </defs>
      <rect width="400" height="500" fill="url(#g)"/>
      <circle cx="200" cy="215" r="56" fill="none" stroke="#14b8a6" stroke-width="2" opacity="0.45"/>
      <text x="200" y="223" text-anchor="middle" fill="#2dd4bf" font-family="Arial, sans-serif" font-size="22" font-weight="700" opacity="0.85">K.PK</text>
      <text x="200" y="305" text-anchor="middle" fill="#94a3b8" font-family="Arial, sans-serif" font-size="15" font-weight="600">Photo Coming Soon</text>
      <text x="200" y="328" text-anchor="middle" fill="#64748b" font-family="Arial, sans-serif" font-size="12">KAIZOKUO.PK</text>
    </svg>`
  );

let products = [];
let cart = [];
try {
  const saved = JSON.parse(localStorage.getItem("kaizokuo_cart") || "[]");
  cart = Array.isArray(saved) ? saved : [];
} catch {
  cart = [];
}

let activeCategory = "all";
let activeSeries = "all";
let currentPage = 1;
let toastTimer = null;

// DOM refs
const productGrid = document.getElementById("productGrid");
const emptyState = document.getElementById("emptyState");
const itemCountEl = document.getElementById("itemCount");
const paginationEl = document.getElementById("pagination");
const categoryTabsEl = document.getElementById("categoryTabs");
const seriesPillsWrap = document.getElementById("seriesPillsWrap");
const seriesPillsEl = document.getElementById("seriesPills");
const searchInput = document.getElementById("searchInput");
const sortSelect = document.getElementById("sortSelect");
const inStockOnlyEl = document.getElementById("inStockOnly");
const resetFiltersBtn = document.getElementById("resetFiltersBtn");
const cartDrawer = document.getElementById("cartDrawer");
const cartBackdrop = document.getElementById("cartBackdrop");
const cartBadge = document.getElementById("cartBadge");
const cartItemsEl = document.getElementById("cartItems");
const cartItemCountText = document.getElementById("cartItemCountText");
const subtotalText = document.getElementById("subtotalText");
const deliveryText = document.getElementById("deliveryText");
const totalText = document.getElementById("totalText");
const claimIgBtn = document.getElementById("claimIgBtn");
const copyOrderBtn = document.getElementById("copyOrderBtn");
const livePillText = document.getElementById("livePillText");
const toast = document.getElementById("toast");

// Close cart by default on mobile screens so it doesn't cover the catalog
if (window.innerWidth <= 900) {
  cartDrawer.classList.add("closed");
}
deliveryText.textContent = formatPkr(CONFIG.DELIVERY_CHARGE);

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatPkr(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n < 0) return "Ask Price";
  return "PKR " + Math.round(n).toLocaleString("en-PK");
}

function parsePrice(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? "").replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function parseQty(val) {
  if (typeof val === "number") return Math.max(0, Math.floor(val));
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return 0;
  if (s === "sold out" || s === "out of stock" || s === "no") return 0;
  const num = parseInt(s.replace(/[^0-9-]/g, ""), 10);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function normalizeCategory(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "Other";
  const lower = s.toLowerCase();
  const map = {
    manga: "Manga",
    mangas: "Manga",
    book: "Manga",
    books: "Manga",
    comic: "Manga",
    comics: "Manga",
    figure: "Figures",
    figures: "Figures",
    statue: "Figures",
    statues: "Figures",
    funko: "Funko",
    funkos: "Funko",
    "funko pop": "Funko",
    pop: "Funko",
    merch: "Merch",
    merchandise: "Merch",
    keychain: "Merch",
    keychains: "Merch",
    plush: "Plushies",
    plushie: "Plushies",
    plushies: "Plushies"
  };
  if (map[lower]) return map[lower];
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function resolveImageUrl(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return PLACEHOLDER_SVG;

  // Google Drive share link conversion
  const driveFileMatch = s.match(/drive\.google\.com\/file\/d\/([^/?#]+)/i);
  if (driveFileMatch) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileMatch[1])}&sz=w800`;
  }
  const driveIdMatch = s.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([^&#]+)/i);
  if (driveIdMatch) {
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveIdMatch[1])}&sz=w800`;
  }

  if (/^https?:\/\//i.test(s) || s.startsWith("data:")) return s;
  if (s.startsWith("images/") || s.startsWith("./")) return s;
  return `images/${s}`;
}

function handleImgError(img) {
  const triedRaw = img.dataset.triedRaw;
  const rawSrc = img.dataset.rawSrc || "";
  if (!triedRaw && rawSrc && !/^https?:\/\//i.test(rawSrc) && !rawSrc.startsWith("data:") && !rawSrc.startsWith("images/")) {
    img.dataset.triedRaw = "1";
    img.src = rawSrc;
    return;
  }
  img.onerror = null;
  img.src = PLACEHOLDER_SVG;
}

// RFC-4180 CSV parser (supports quoted fields, commas inside quotes, escaped "" quotes, and multiline values)
function parseCSVRows(csvText) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" && next === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
      i++;
    } else if (ch === "\n" || ch === "\r") {
      row.push(field.trim());
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

function findColumnIndex(headers, candidates) {
  for (const name of candidates) {
    const idx = headers.indexOf(name);
    if (idx !== -1) return idx;
  }
  return -1;
}

function normalizeProductList(rawItems) {
  const idCounters = {};
  return rawItems
    .map((item, idx) => {
      const title = String(item.title ?? "").trim();
      if (!title) return null;
      const category = normalizeCategory(item.category);
      const catKey = category.toLowerCase();
      let id = String(item.id ?? "").trim();
      if (!id) {
        const prefix = category.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "ITM";
        idCounters[prefix] = (idCounters[prefix] || 0) + 1;
        id = `${prefix}-${String(idCounters[prefix]).padStart(3, "0")}`;
      }
      const series = String(item.series ?? "").trim() || "Other";
      const condition = String(item.condition ?? "").trim();
      const description = String(item.description ?? "").trim();
      const pricePkr = parsePrice(item.pricePkr);
      const qty = parseQty(item.qty);
      const rawImage = String(item.image ?? "").trim();

      return {
        idx,
        id,
        category,
        catKey,
        title,
        series,
        condition,
        description,
        pricePkr,
        qty,
        rawImage,
        image: resolveImageUrl(rawImage)
      };
    })
    .filter(Boolean);
}

function parseProductsFromCSV(csvText) {
  const rows = parseCSVRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim().toLowerCase());

  const idIdx = findColumnIndex(headers, ["id", "sku", "code", "item id"]);
  const catIdx = findColumnIndex(headers, ["category", "type", "cat"]);
  const titleIdx = findColumnIndex(headers, ["title", "name", "product", "item", "item name"]);
  const seriesIdx = findColumnIndex(headers, ["series", "anime", "franchise"]);
  const condIdx = findColumnIndex(headers, ["condition", "status", "grade"]);
  const priceIdx = findColumnIndex(headers, ["pricepkr", "price (pkr)", "price", "pkr", "cost"]);
  const qtyIdx = findColumnIndex(headers, ["qty", "stock", "quantity", "count", "available"]);
  const imgIdx = findColumnIndex(headers, ["image", "photo", "img", "image url", "photo url"]);
  const descIdx = findColumnIndex(headers, ["description", "notes", "desc", "details", "note"]);

  const items = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const title = titleIdx !== -1 ? r[titleIdx] : r[0];
    if (!title) continue;
    items.push({
      id: idIdx !== -1 ? r[idIdx] : "",
      category: catIdx !== -1 ? r[catIdx] : "Other",
      title,
      series: seriesIdx !== -1 ? r[seriesIdx] : "",
      condition: condIdx !== -1 ? r[condIdx] : "",
      pricePkr: priceIdx !== -1 ? r[priceIdx] : 0,
      qty: qtyIdx !== -1 ? r[qtyIdx] : 0,
      image: imgIdx !== -1 ? r[imgIdx] : "",
      description: descIdx !== -1 ? r[descIdx] : ""
    });
  }
  return normalizeProductList(items);
}

async function loadProducts() {
  let loaded = false;

  if (CONFIG.SHEET_CSV_URL) {
    try {
      const res = await fetch(CONFIG.SHEET_CSV_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const csvText = await res.text();
      const parsed = parseProductsFromCSV(csvText);
      if (parsed.length > 0) {
        products = parsed;
        loaded = true;
        livePillText.textContent = "LIVE SHEET";
      }
    } catch (err) {
      console.warn("Google Sheet load failed, falling back to stock.json:", err);
    }
  }

  if (!loaded) {
    try {
      const res = await fetch(CONFIG.FALLBACK_JSON_URL, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      products = normalizeProductList(Array.isArray(json) ? json : []);
      livePillText.textContent = "LIVE STOCK";
    } catch (err) {
      productGrid.innerHTML = "";
      emptyState.classList.remove("hidden");
      itemCountEl.textContent = "0 items";
      emptyState.querySelector(".empty-title").textContent = "Could not load inventory";
      emptyState.querySelector(".empty-subtitle").textContent =
        "Please refresh the page or check data/stock.json.";
      return;
    }
  }

  // Prune cart items that no longer exist or are sold out
  cart = cart
    .map((c) => {
      const p = products.find((prod) => prod.id === c.id);
      if (!p || p.qty <= 0) return null;
      return { id: c.id, qty: Math.min(c.qty, p.qty) };
    })
    .filter(Boolean);
  saveCart();

  renderCategoryTabs();
  renderSeriesPills();
  render();
  renderCart();
}

function getAllCategories() {
  const seen = new Map();
  for (const label of CONFIG.DEFAULT_CATEGORIES) {
    seen.set(label.toLowerCase(), label);
  }
  for (const p of products) {
    if (!seen.has(p.catKey)) {
      seen.set(p.catKey, p.category);
    }
  }
  return Array.from(seen.entries()).map(([key, label]) => ({
    key,
    label,
    count: products.filter((p) => p.catKey === key).length
  }));
}

function renderCategoryTabs() {
  const categories = getAllCategories();
  const buttons = [
    `<button class="tab-btn ${activeCategory === "all" ? "active" : ""}" data-cat="all" role="tab">
      All <span class="tab-count">${products.length}</span>
    </button>`,
    ...categories.map(
      (cat) => `
        <button class="tab-btn ${activeCategory === cat.key ? "active" : ""}" data-cat="${escapeHtml(cat.key)}" role="tab">
          ${escapeHtml(cat.label)} <span class="tab-count">${cat.count}</span>
        </button>`
    )
  ];
  categoryTabsEl.innerHTML = buttons.join("");
}

function renderSeriesPills() {
  const pool = activeCategory === "all"
    ? products
    : products.filter((p) => p.catKey === activeCategory);

  const seriesCounts = new Map();
  for (const p of pool) {
    if (!p.series || p.series.toLowerCase() === "other") continue;
    seriesCounts.set(p.series, (seriesCounts.get(p.series) || 0) + 1);
  }

  const seriesList = Array.from(seriesCounts.keys()).sort((a, b) => a.localeCompare(b));
  if (seriesList.length === 0) {
    seriesPillsWrap.classList.add("hidden");
    activeSeries = "all";
    return;
  }

  if (activeSeries !== "all" && !seriesList.some((s) => s.toLowerCase() === activeSeries.toLowerCase())) {
    activeSeries = "all";
  }

  seriesPillsWrap.classList.remove("hidden");
  seriesPillsEl.innerHTML = [
    `<button class="pill-btn ${activeSeries === "all" ? "active" : ""}" data-series="all">All Series</button>`,
    ...seriesList.map(
      (s) =>
        `<button class="pill-btn ${activeSeries.toLowerCase() === s.toLowerCase() ? "active" : ""}" data-series="${escapeHtml(s)}">${escapeHtml(s)}</button>`
    )
  ].join("");
}

function getFilteredProducts() {
  const q = searchInput.value.trim().toLowerCase();
  const inStockOnly = inStockOnlyEl.checked;

  const list = products.filter((p) => {
    if (inStockOnly && p.qty <= 0) return false;
    const matchCat = activeCategory === "all" || p.catKey === activeCategory;
    const matchSeries = activeSeries === "all" || p.series.toLowerCase() === activeSeries.toLowerCase();
    const matchSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.series.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q);
    return matchCat && matchSeries && matchSearch;
  });

  const sort = sortSelect.value;
  list.sort((a, b) => {
    // Always keep available items before sold-out items
    const aAvail = a.qty > 0 ? 1 : 0;
    const bAvail = b.qty > 0 ? 1 : 0;
    if (bAvail !== aAvail) return bAvail - aAvail;

    if (sort === "low") return a.pricePkr - b.pricePkr || a.idx - b.idx;
    if (sort === "high") return b.pricePkr - a.pricePkr || a.idx - b.idx;
    if (sort === "stock") return b.qty - a.qty || a.idx - b.idx;
    return a.idx - b.idx;
  });

  return list;
}

function render() {
  const filtered = getFilteredProducts();
  itemCountEl.textContent = `${filtered.length} ${filtered.length === 1 ? "item" : "items"}`;

  if (filtered.length === 0) {
    productGrid.innerHTML = "";
    paginationEl.innerHTML = "";
    emptyState.classList.remove("hidden");
    return;
  }

  emptyState.classList.add("hidden");

  const totalPages = Math.max(1, Math.ceil(filtered.length / CONFIG.ITEMS_PER_PAGE));
  if (currentPage > totalPages) currentPage = 1;
  const start = (currentPage - 1) * CONFIG.ITEMS_PER_PAGE;
  const pageItems = filtered.slice(start, start + CONFIG.ITEMS_PER_PAGE);

  productGrid.innerHTML = pageItems
    .map((p) => {
      const isOut = p.qty === 0;
      const stockClass = isOut ? "badge-out" : p.qty === 1 ? "badge-low" : "badge-stock";
      const stockLabel = isOut ? "Sold Out" : p.qty === 1 ? "Low Stock (1)" : `In Stock (${p.qty})`;
      const showCondition =
        p.condition &&
        p.condition.toLowerCase() !== "in stock" &&
        p.condition.toLowerCase() !== "sold out";

      return `
        <article class="card ${isOut ? "sold-out" : ""}">
          <div class="card-img-wrap">
            <img
              src="${escapeHtml(p.image)}"
              data-raw-src="${escapeHtml(p.rawImage)}"
              alt="${escapeHtml(p.title)}"
              loading="lazy"
            />
            <div class="badges-overlay">
              <span class="badge">${escapeHtml(p.category)}</span>
              <span class="badge ${stockClass}">${stockLabel}</span>
            </div>
            ${showCondition ? `<span class="card-condition">${escapeHtml(p.condition)}</span>` : ""}
          </div>
          <div class="card-body">
            <p class="card-series">${escapeHtml(p.series)}</p>
            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            ${p.description ? `<p class="card-desc">${escapeHtml(p.description)}</p>` : ""}
            <div class="card-bottom">
              <div class="card-price-row">
                <div class="card-price">${formatPkr(p.pricePkr)}</div>
                <span class="card-id">${escapeHtml(p.id)}</span>
              </div>
              <button class="add-btn" data-add-id="${escapeHtml(p.id)}" ${isOut ? "disabled" : ""}>
                ${isOut ? "Sold Out" : "Add to Cart"}
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");

  // Attach image fallback handlers cleanly
  productGrid.querySelectorAll("img").forEach((img) => {
    img.addEventListener("error", () => handleImgError(img));
  });

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  if (totalPages <= 1) {
    paginationEl.innerHTML = "";
    return;
  }
  const parts = [];
  if (currentPage > 1) {
    parts.push(`<button class="page-btn" data-page="${currentPage - 1}">← Prev</button>`);
  }
  for (let i = 1; i <= totalPages; i++) {
    parts.push(
      `<button class="page-btn ${i === currentPage ? "active" : ""}" data-page="${i}">${i}</button>`
    );
  }
  if (currentPage < totalPages) {
    parts.push(`<button class="page-btn" data-page="${currentPage + 1}">Next →</button>`);
  }
  paginationEl.innerHTML = parts.join("");
}

function saveCart() {
  try {
    localStorage.setItem("kaizokuo_cart", JSON.stringify(cart));
  } catch {
    // ignore storage quota errors
  }
}

function addToCart(id) {
  const product = products.find((p) => p.id === id);
  if (!product || product.qty <= 0) return;
  const existing = cart.find((item) => item.id === id);
  if (existing) {
    if (existing.qty < product.qty) {
      existing.qty += 1;
    } else {
      showToast(`Max available stock (${product.qty}) already in cart.`);
      return;
    }
  } else {
    cart.push({ id: product.id, qty: 1 });
  }
  saveCart();
  cartDrawer.classList.remove("closed");
  renderCart();
}

function updateCartQty(id, delta) {
  const item = cart.find((c) => c.id === id);
  const product = products.find((p) => p.id === id);
  if (!item || !product) return;
  item.qty += delta;
  if (item.qty <= 0) {
    cart = cart.filter((c) => c.id !== id);
  } else if (item.qty > product.qty) {
    item.qty = product.qty;
    showToast(`Only ${product.qty} in stock.`);
  }
  saveCart();
  renderCart();
}

function removeFromCart(id) {
  cart = cart.filter((c) => c.id !== id);
  saveCart();
  renderCart();
}

function renderCart() {
  const totalQty = cart.reduce((sum, c) => sum + c.qty, 0);
  cartBadge.textContent = totalQty;
  cartItemCountText.textContent = `${totalQty} ${totalQty === 1 ? "Item" : "Items"}`;

  const hasItems = cart.length > 0;
  claimIgBtn.disabled = !hasItems;
  copyOrderBtn.disabled = !hasItems;

  if (!hasItems) {
    cartItemsEl.innerHTML = `<p class="empty-cart">Your cart is empty.<br/>Tap <strong>Add to Cart</strong> on any item.</p>`;
    subtotalText.textContent = "PKR 0";
    totalText.textContent = "PKR 0";
    return;
  }

  let subtotal = 0;
  cartItemsEl.innerHTML = cart
    .map((c) => {
      const p = products.find((prod) => prod.id === c.id);
      if (!p) return "";
      const lineTotal = p.pricePkr * c.qty;
      subtotal += lineTotal;
      return `
        <div class="cart-item">
          <img
            src="${escapeHtml(p.image)}"
            data-raw-src="${escapeHtml(p.rawImage)}"
            alt="${escapeHtml(p.title)}"
          />
          <div class="cart-item-info">
            <div class="cart-item-title" title="${escapeHtml(p.title)}">${escapeHtml(p.title)}</div>
            <div class="cart-item-bottom">
              <div class="qty-ctrl">
                <button data-qty-id="${escapeHtml(p.id)}" data-qty-delta="-1" aria-label="Decrease quantity">−</button>
                <span>${c.qty}</span>
                <button data-qty-id="${escapeHtml(p.id)}" data-qty-delta="1" aria-label="Increase quantity">+</button>
              </div>
              <span class="cart-item-price">${formatPkr(lineTotal)}</span>
            </div>
          </div>
          <button class="remove-btn" data-remove-id="${escapeHtml(p.id)}" title="Remove" aria-label="Remove item">&times;</button>
        </div>
      `;
    })
    .join("");

  cartItemsEl.querySelectorAll("img").forEach((img) => {
    img.addEventListener("error", () => handleImgError(img));
  });

  subtotalText.textContent = formatPkr(subtotal);
  totalText.textContent = formatPkr(subtotal + CONFIG.DELIVERY_CHARGE);
}

function buildOrderMessage() {
  if (cart.length === 0) return "";
  let subtotal = 0;
  const lines = cart
    .map((c) => {
      const p = products.find((prod) => prod.id === c.id);
      if (!p) return "";
      const lineTotal = p.pricePkr * c.qty;
      subtotal += lineTotal;
      return `- ${c.qty}x ${p.title} [${p.id}] (${formatPkr(lineTotal)})`;
    })
    .filter(Boolean);

  return [
    "Assalam-o-Alaikum Kaizokuo.pk! I'd like to claim:",
    ...lines,
    "",
    `Subtotal: ${formatPkr(subtotal)}`,
    `Delivery Charges: ${formatPkr(CONFIG.DELIVERY_CHARGE)}`,
    `Total: ${formatPkr(subtotal + CONFIG.DELIVERY_CHARGE)}`
  ].join("\n");
}

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
  }
  fallbackCopy(text);
  return Promise.resolve();
}

function fallbackCopy(text) {
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand("copy"); } catch { /* ignore */ }
  document.body.removeChild(ta);
}

function showToast(msg) {
  toast.textContent = msg;
  toast.style.display = "block";
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.display = "none";
  }, 2600);
}

// Event Listeners (event delegation for safety & speed with 200+ items)
productGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-add-id]");
  if (!btn || btn.disabled) return;
  addToCart(btn.dataset.addId);
});

paginationEl.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-page]");
  if (!btn) return;
  currentPage = parseInt(btn.dataset.page, 10) || 1;
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

cartItemsEl.addEventListener("click", (e) => {
  const qtyBtn = e.target.closest("[data-qty-id]");
  if (qtyBtn) {
    updateCartQty(qtyBtn.dataset.qtyId, parseInt(qtyBtn.dataset.qtyDelta, 10));
    return;
  }
  const rmBtn = e.target.closest("[data-remove-id]");
  if (rmBtn) {
    removeFromCart(rmBtn.dataset.removeId);
  }
});

categoryTabsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".tab-btn");
  if (!btn) return;
  activeCategory = btn.dataset.cat;
  activeSeries = "all";
  currentPage = 1;
  renderCategoryTabs();
  renderSeriesPills();
  render();
});

seriesPillsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".pill-btn");
  if (!btn) return;
  const s = btn.dataset.series;
  activeSeries = activeSeries === s ? "all" : s;
  currentPage = 1;
  renderSeriesPills();
  render();
});

searchInput.addEventListener("input", () => {
  currentPage = 1;
  render();
});

sortSelect.addEventListener("change", () => {
  currentPage = 1;
  render();
});

inStockOnlyEl.addEventListener("change", () => {
  currentPage = 1;
  render();
});

resetFiltersBtn.addEventListener("click", () => {
  searchInput.value = "";
  activeCategory = "all";
  activeSeries = "all";
  inStockOnlyEl.checked = false;
  sortSelect.value = "featured";
  currentPage = 1;
  renderCategoryTabs();
  renderSeriesPills();
  render();
});

claimIgBtn.addEventListener("click", () => {
  const text = buildOrderMessage();
  if (!text) return;
  copyText(text);
  showToast("Order copied! Paste it in Instagram DM.");
  setTimeout(() => {
    window.open(`https://instagram.com/${CONFIG.IG_HANDLE}`, "_blank", "noopener,noreferrer");
  }, 500);
});

copyOrderBtn.addEventListener("click", () => {
  const text = buildOrderMessage();
  if (!text) return;
  copyText(text);
  showToast("Order summary copied to clipboard!");
});

document.getElementById("cartToggleBtn").addEventListener("click", () => {
  cartDrawer.classList.toggle("closed");
});

document.getElementById("cartCloseBtn").addEventListener("click", () => {
  cartDrawer.classList.add("closed");
});

cartBackdrop.addEventListener("click", () => {
  cartDrawer.classList.add("closed");
});

loadProducts();
