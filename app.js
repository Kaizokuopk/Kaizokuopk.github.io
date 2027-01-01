const CONFIG = {
  // Paste your Google Sheet "Publish to web -> CSV" URL here to update 200+ items live.
  // Leave blank to load from FALLBACK_JSON_URL (data/stock.json).
  SHEET_CSV_URL: "https://docs.google.com/spreadsheets/d/1bVUyTSfUOGm9mB1ROm0xnyIuQ3d5o2DXsM2-Tm7elG4/gviz/tq?tqx=out:csv&sheet=Inventory",
  FALLBACK_JSON_URL: "data/stock.json",
  DELIVERY_CHARGE: 350,
  ITEMS_PER_PAGE: 25,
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

// Modal state
let modalProduct = null;
let modalImgIndex = 0;
let modalSelectedVariants = new Set();
let touchStartX = 0;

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
const toast = document.getElementById("toast");

// Modal DOM refs
const productModal = document.getElementById("productModal");
const modalCloseBtn = document.getElementById("modalCloseBtn");
const modalGallery = document.getElementById("modalGallery");
const modalImg = document.getElementById("modalImg");
const modalPrevBtn = document.getElementById("modalPrevBtn");
const modalNextBtn = document.getElementById("modalNextBtn");
const modalPhotoCount = document.getElementById("modalPhotoCount");
const modalDots = document.getElementById("modalDots");
const modalBadges = document.getElementById("modalBadges");
const modalSeries = document.getElementById("modalSeries");
const modalTitle = document.getElementById("modalTitle");
const modalDesc = document.getElementById("modalDesc");
const modalVariants = document.getElementById("modalVariants");
const modalSelectedSummary = document.getElementById("modalSelectedSummary");
const modalPrice = document.getElementById("modalPrice");
const modalAddBtn = document.getElementById("modalAddBtn");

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

function parsePriceInfo(val) {
  if (typeof val === "number") {
    const n = Number.isFinite(val) ? val : 0;
    return { min: n, max: n, isRange: false };
  }
  const s = String(val ?? "").trim();
  const rangeMatch = s.match(/([\d,]+)\s*[-–—to]+\s*([\d,]+)/i);
  if (rangeMatch) {
    const a = parseFloat(rangeMatch[1].replace(/,/g, ""));
    const b = parseFloat(rangeMatch[2].replace(/,/g, ""));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      const min = Math.min(a, b);
      const max = Math.max(a, b);
      return { min, max, isRange: min !== max };
    }
  }
  const cleaned = s.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  const n = Number.isFinite(num) ? num : 0;
  return { min: n, max: n, isRange: false };
}

function formatPriceDisplay(p) {
  if (!p || p.pricePkr <= 0) return "Ask Price";
  if (p.isRange && p.maxPricePkr > p.pricePkr) {
    return `PKR ${Math.round(p.pricePkr).toLocaleString("en-PK")} – ${Math.round(p.maxPricePkr).toLocaleString("en-PK")}`;
  }
  return formatPkr(p.pricePkr);
}

function parseQty(val) {
  if (typeof val === "number") return Math.max(0, Math.floor(val));
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return 0;
  if (s === "sold out" || s === "out of stock" || s === "no") return 0;
  const num = parseInt(s.replace(/[^0-9-]/g, ""), 10);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function slugify(str) {
  return String(str ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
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

function parseImageList(item) {
  const rawEntries = [];
  const pushVal = (v) => {
    if (Array.isArray(v)) {
      v.forEach(pushVal);
    } else if (typeof v === "string") {
      // Split comma or pipe separated paths (e.g. "images/1.jpg, images/1b.jpg")
      v.split(/[,|]+/).forEach((part) => {
        const trimmed = part.trim();
        if (trimmed) rawEntries.push(trimmed);
      });
    }
  };

  pushVal(item.images);
  pushVal(item.image);

  const seen = new Set();
  const resolved = [];
  for (const raw of rawEntries) {
    const url = resolveImageUrl(raw);
    if (!seen.has(url)) {
      seen.add(url);
      resolved.push({ raw, url });
    }
  }

  if (resolved.length === 0) {
    return [{ raw: "", url: PLACEHOLDER_SVG }];
  }
  return resolved;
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

function parseVariants(raw) {
  if (!raw) return [];
  const list = [];
  const addEntry = (label, priceRaw, qtyRaw) => {
    const cleanLabel = String(label ?? "").trim();
    if (!cleanLabel) return;
    const isSold = /\bsold\b/i.test(cleanLabel) || qtyRaw === 0 || String(qtyRaw).trim() === "0";
    const strippedLabel = cleanLabel.replace(/\(\s*sold\s*\)/gi, "").trim();
    const p = parsePriceInfo(priceRaw).min;
    if (!strippedLabel) return;
    list.push({
      label: strippedLabel,
      pricePkr: p,
      qty: isSold ? 0 : (parseQty(qtyRaw ?? 1) || 1)
    });
  };

  if (Array.isArray(raw)) {
    raw.forEach((v) => {
      if (v && typeof v === "object") {
        addEntry(v.label || v.name, v.pricePkr ?? v.price, v.qty ?? 1);
      }
    });
  } else if (typeof raw === "string") {
    raw.split(/[,|\n]+/).forEach((part) => {
      const s = part.trim();
      if (!s) return;
      const m = s.match(/^(.+?)\s*[:=\-]\s*([\d,]+)(.*)$/);
      if (m) {
        const label = m[1].trim();
        const price = m[2];
        const extra = m[3] || "";
        const isSold = /\bsold\b/i.test(extra) || /\bsold\b/i.test(label);
        addEntry(label, price, isSold ? 0 : 1);
      }
    });
  }
  return list;
}

function normalizeProductList(rawItems) {
  const usedIds = new Map();
  return rawItems
    .map((item, idx) => {
      const title = String(item.title ?? "").trim();
      if (!title) return null;
      const category = normalizeCategory(item.category);
      const catKey = category.toLowerCase();

      // Internal cart key — generated from title slug if not provided (never displayed publicly)
      let id = String(item.id ?? "").trim();
      if (!id) {
        const base = slugify(title);
        const count = (usedIds.get(base) || 0) + 1;
        usedIds.set(base, count);
        id = count === 1 ? base : `${base}-${count}`;
      } else {
        const count = (usedIds.get(id) || 0) + 1;
        usedIds.set(id, count);
        if (count > 1) id = `${id}-${count}`;
      }

      const series = String(item.series ?? "").trim() || "Other";
      const condition = String(item.condition ?? "").trim();
      const description = String(item.description ?? "").trim();
      const variants = parseVariants(item.variants);
      let priceInfo = parsePriceInfo(item.pricePkr);

      const availVars = variants.filter((v) => v.qty > 0 && v.pricePkr > 0);
      const pricedVars = availVars.length > 0 ? availVars : variants.filter((v) => v.pricePkr > 0);
      if (pricedVars.length > 0) {
        const prices = pricedVars.map((v) => v.pricePkr);
        const minV = Math.min(...prices);
        const maxV = Math.max(...prices);
        priceInfo = { min: minV, max: maxV, isRange: minV !== maxV };
      }

      const qty = variants.length > 0
        ? variants.reduce((sum, v) => sum + v.qty, 0)
        : parseQty(item.qty);
      const media = parseImageList(item);

      return {
        idx,
        id,
        category,
        catKey,
        title,
        series,
        condition,
        description,
        variants,
        pricePkr: priceInfo.min,
        maxPricePkr: priceInfo.max,
        isRange: priceInfo.isRange,
        qty,
        images: media.map((m) => m.url),
        rawImages: media.map((m) => m.raw),
        image: media[0].url,
        rawImage: media[0].raw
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
  const imgIdx = findColumnIndex(headers, ["images", "photos", "image", "photo", "img", "image url", "photo url"]);
  const descIdx = findColumnIndex(headers, ["description", "notes", "desc", "details", "note"]);
  const varIdx = findColumnIndex(headers, ["variants", "options", "volumes", "vols", "choices"]);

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
      images: imgIdx !== -1 ? r[imgIdx] : "",
      description: descIdx !== -1 ? r[descIdx] : "",
      variants: varIdx !== -1 ? r[varIdx] : ""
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
      const contentType = (res.headers.get("content-type") || "").toLowerCase();
      const csvText = await res.text();
      const trimmed = csvText.trim();
      if (contentType.includes("text/html") || trimmed.startsWith("<")) {
        throw new Error("Sheet is not publicly viewable yet (returned HTML)");
      }
      const rows = parseCSVRows(csvText);
      const hasValidHeaders =
        rows.length >= 1 &&
        rows[0].some((h) => ["title", "name", "product", "item", "item name"].includes(h.trim().toLowerCase()));
      if (hasValidHeaders) {
        products = parseProductsFromCSV(csvText);
        loaded = true;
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
      const resolved = resolveCartEntry(c);
      if (!resolved || resolved.maxQty <= 0) return null;
      return { id: c.id, qty: Math.min(c.qty, resolved.maxQty) };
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
  const inStockOnly = inStockOnlyEl && inStockOnlyEl.checked;

  const list = products.filter((p) => {
    if (inStockOnly && p.qty <= 0) return false;
    const matchCat = activeCategory === "all" || p.catKey === activeCategory;
    const matchSeries = activeSeries === "all" || p.series.toLowerCase() === activeSeries.toLowerCase();
    const matchSearch =
      !q ||
      p.title.toLowerCase().includes(q) ||
      p.series.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q);
    return matchCat && matchSeries && matchSearch;
  });

  const sort = sortSelect.value;
  list.sort((a, b) => {
    const aAvail = a.qty > 0 ? 1 : 0;
    const bAvail = b.qty > 0 ? 1 : 0;
    if (bAvail !== aAvail) return bAvail - aAvail;

    if (sort === "low") return a.pricePkr - b.pricePkr || a.idx - b.idx;
    if (sort === "high") return (b.maxPricePkr || b.pricePkr) - (a.maxPricePkr || a.pricePkr) || a.idx - b.idx;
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
      const multiCount = p.images.length > 1 ? p.images.length : 0;

      return `
        <article class="card ${isOut ? "sold-out" : ""}" data-open-id="${escapeHtml(p.id)}">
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
            ${multiCount ? `<span class="multi-photo-badge">1/${multiCount}</span>` : ""}
          </div>
          <div class="card-body">
            <p class="card-series">${escapeHtml(p.series)}</p>
            <h3 class="card-title">${escapeHtml(p.title)}</h3>
            <div class="card-bottom">
              <div class="card-price-row">
                <div class="card-price">${formatPriceDisplay(p)}</div>
              </div>
              ${
                p.variants.length > 0 && !isOut
                  ? `<button class="add-btn" data-open-btn="${escapeHtml(p.id)}">Choose Option</button>`
                  : `<button class="add-btn" data-add-id="${escapeHtml(p.id)}" ${isOut ? "disabled" : ""}>
                      ${isOut ? "Sold Out" : "Add to Cart"}
                    </button>`
              }
            </div>
          </div>
        </article>
      `;
    })
    .join("");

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

/* ---- Product Quick-View Lightbox Modal ---- */
function openProductModal(id) {
  const p = products.find((item) => item.id === id);
  if (!p) return;

  modalProduct = p;
  modalImgIndex = 0;
  modalSelectedVariants = new Set();

  const isOut = p.qty === 0;
  const stockClass = isOut ? "badge-out" : p.qty === 1 ? "badge-low" : "badge-stock";
  const stockLabel = isOut ? "Sold Out" : p.qty === 1 ? "Low Stock (1)" : `In Stock (${p.qty})`;
  const showCondition =
    p.condition &&
    p.condition.toLowerCase() !== "in stock" &&
    p.condition.toLowerCase() !== "sold out";

  modalBadges.innerHTML = [
    `<span class="badge">${escapeHtml(p.category)}</span>`,
    `<span class="badge ${stockClass}">${stockLabel}</span>`,
    showCondition ? `<span class="badge">${escapeHtml(p.condition)}</span>` : ""
  ].join("");

  modalSeries.textContent = p.series;
  modalTitle.textContent = p.title;

  if (p.description) {
    modalDesc.textContent = p.description;
    modalDesc.classList.remove("hidden");
  } else {
    modalDesc.textContent = "";
    modalDesc.classList.add("hidden");
  }

  renderModalVariants();
  updateModalGallery();
  productModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
}

function renderModalVariants() {
  if (!modalProduct) return;
  const p = modalProduct;
  const isOut = p.qty === 0;
  const vars = p.variants || [];

  if (vars.length === 0) {
    modalVariants.innerHTML = "";
    modalVariants.classList.add("hidden");
    modalSelectedSummary.classList.add("hidden");
    modalPrice.textContent = formatPriceDisplay(p);
    modalAddBtn.disabled = isOut;
    modalAddBtn.textContent = isOut ? "Sold Out" : "Add to Cart";
    return;
  }

  modalVariants.classList.remove("hidden");
  modalVariants.innerHTML = `
    <div class="variants-label">Tap option(s) to select:</div>
    <div class="variants-grid">
      ${vars
        .map((v) => {
          const vSold = v.qty <= 0;
          const isSel = !vSold && modalSelectedVariants.has(v.label);
          return `
            <button
              type="button"
              class="variant-chip ${isSel ? "selected" : ""}"
              data-var-label="${escapeHtml(v.label)}"
              ${vSold ? "disabled" : ""}
            >
              <span class="variant-chip-name">${escapeHtml(v.label)}</span>
              <span class="variant-chip-price">${vSold ? "Sold" : formatPkr(v.pricePkr)}</span>
            </button>
          `;
        })
        .join("")}
    </div>
  `;

  const selectedList = vars.filter((v) => v.qty > 0 && modalSelectedVariants.has(v.label));
  if (selectedList.length === 0) {
    modalSelectedSummary.textContent = "Select at least 1 option above";
    modalSelectedSummary.classList.remove("hidden");
    modalPrice.textContent = formatPriceDisplay(p);
    modalAddBtn.disabled = true;
    modalAddBtn.textContent = isOut ? "Sold Out" : "Select Option(s)";
  } else {
    const sum = selectedList.reduce((acc, v) => acc + v.pricePkr, 0);
    modalSelectedSummary.textContent = `${selectedList.length} selected (${selectedList.map((v) => v.label).join(", ")})`;
    modalSelectedSummary.classList.remove("hidden");
    modalPrice.textContent = formatPkr(sum);
    modalAddBtn.disabled = false;
    modalAddBtn.textContent = `Add ${selectedList.length} to Cart`;
  }
}

function updateModalGallery() {
  if (!modalProduct) return;
  const imgs = modalProduct.images;
  const raws = modalProduct.rawImages;
  const total = imgs.length;

  if (modalImgIndex >= total) modalImgIndex = 0;
  if (modalImgIndex < 0) modalImgIndex = total - 1;

  modalImg.dataset.triedRaw = "";
  modalImg.dataset.rawSrc = raws[modalImgIndex] || "";
  modalImg.onerror = () => handleImgError(modalImg);
  modalImg.src = imgs[modalImgIndex];
  modalImg.alt = `${modalProduct.title} (photo ${modalImgIndex + 1} of ${total})`;

  const hasMultiple = total > 1;
  modalPrevBtn.classList.toggle("hidden", !hasMultiple);
  modalNextBtn.classList.toggle("hidden", !hasMultiple);
  modalPhotoCount.classList.toggle("hidden", !hasMultiple);
  modalDots.classList.toggle("hidden", !hasMultiple);

  if (hasMultiple) {
    modalPhotoCount.textContent = `${modalImgIndex + 1} / ${total}`;
    modalDots.innerHTML = imgs
      .map(
        (_, i) =>
          `<button class="modal-dot ${i === modalImgIndex ? "active" : ""}" data-dot-idx="${i}" role="tab" aria-selected="${i === modalImgIndex}" aria-label="View photo ${i + 1}"></button>`
      )
      .join("");
  } else {
    modalDots.innerHTML = "";
  }
}

function stepModalPhoto(delta) {
  if (!modalProduct || modalProduct.images.length <= 1) return;
  modalImgIndex = (modalImgIndex + delta + modalProduct.images.length) % modalProduct.images.length;
  updateModalGallery();
}

function closeProductModal() {
  productModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  modalProduct = null;
}

/* ---- Cart ---- */
function saveCart() {
  try {
    localStorage.setItem("kaizokuo_cart", JSON.stringify(cart));
  } catch {
    // ignore storage quota errors
  }
}

function resolveCartEntry(cartItem) {
  const rawId = String(cartItem.id || "");
  const sepIdx = rawId.indexOf("::");
  if (sepIdx !== -1) {
    const prodId = rawId.slice(0, sepIdx);
    const varLabel = rawId.slice(sepIdx + 2);
    const p = products.find((prod) => prod.id === prodId);
    if (!p) return null;
    const v = (p.variants || []).find((vr) => vr.label === varLabel);
    if (!v) return null;
    return {
      product: p,
      displayTitle: `${p.title} — ${v.label}`,
      unitPrice: v.pricePkr,
      maxQty: v.qty,
      isRange: false
    };
  }
  const p = products.find((prod) => prod.id === rawId);
  if (!p) return null;
  return {
    product: p,
    displayTitle: p.title,
    unitPrice: p.pricePkr,
    maxQty: p.qty,
    isRange: p.isRange
  };
}

function addToCart(cartId) {
  const resolved = resolveCartEntry({ id: cartId });
  if (!resolved || resolved.maxQty <= 0) return;
  const existing = cart.find((item) => item.id === cartId);
  if (existing) {
    if (existing.qty < resolved.maxQty) {
      existing.qty += 1;
    } else {
      showToast(`Max available stock (${resolved.maxQty}) already in cart.`);
      return;
    }
  } else {
    cart.push({ id: cartId, qty: 1 });
  }
  saveCart();
  cartDrawer.classList.remove("closed");
  renderCart();
}

function updateCartQty(cartId, delta) {
  const item = cart.find((c) => c.id === cartId);
  const resolved = resolveCartEntry({ id: cartId });
  if (!item || !resolved) return;
  item.qty += delta;
  if (item.qty <= 0) {
    cart = cart.filter((c) => c.id !== cartId);
  } else if (item.qty > resolved.maxQty) {
    item.qty = resolved.maxQty;
    showToast(`Only ${resolved.maxQty} in stock.`);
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
      const resolved = resolveCartEntry(c);
      if (!resolved) return "";
      const p = resolved.product;
      const lineTotal = resolved.unitPrice * c.qty;
      subtotal += lineTotal;
      const priceLabel = resolved.isRange ? `from ${formatPkr(lineTotal)}` : formatPkr(lineTotal);
      return `
        <div class="cart-item">
          <img
            src="${escapeHtml(p.image)}"
            data-raw-src="${escapeHtml(p.rawImage)}"
            alt="${escapeHtml(resolved.displayTitle)}"
          />
          <div class="cart-item-info">
            <div class="cart-item-title" title="${escapeHtml(resolved.displayTitle)}">${escapeHtml(resolved.displayTitle)}</div>
            <div class="cart-item-bottom">
              <div class="qty-ctrl">
                <button data-qty-id="${escapeHtml(c.id)}" data-qty-delta="-1" aria-label="Decrease quantity">−</button>
                <span>${c.qty}</span>
                <button data-qty-id="${escapeHtml(c.id)}" data-qty-delta="1" aria-label="Increase quantity">+</button>
              </div>
              <span class="cart-item-price">${priceLabel}</span>
            </div>
          </div>
          <button class="remove-btn" data-remove-id="${escapeHtml(c.id)}" title="Remove" aria-label="Remove item">&times;</button>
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
      const resolved = resolveCartEntry(c);
      if (!resolved) return "";
      const lineTotal = resolved.unitPrice * c.qty;
      subtotal += lineTotal;
      const linePrice = resolved.isRange ? `from ${formatPkr(lineTotal)} — confirm selection in DM` : formatPkr(lineTotal);
      return `- ${c.qty}x ${resolved.displayTitle} (${linePrice})`;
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

/* ---- Event Listeners ---- */
productGrid.addEventListener("click", (e) => {
  const addBtn = e.target.closest("[data-add-id]");
  if (addBtn) {
    if (!addBtn.disabled) addToCart(addBtn.dataset.addId);
    return;
  }
  const card = e.target.closest("[data-open-id]");
  if (card) {
    openProductModal(card.dataset.openId);
  }
});

modalCloseBtn.addEventListener("click", closeProductModal);
productModal.addEventListener("click", (e) => {
  if (e.target === productModal) closeProductModal();
});
modalPrevBtn.addEventListener("click", () => stepModalPhoto(-1));
modalNextBtn.addEventListener("click", () => stepModalPhoto(1));
modalDots.addEventListener("click", (e) => {
  const dot = e.target.closest("[data-dot-idx]");
  if (!dot) return;
  modalImgIndex = parseInt(dot.dataset.dotIdx, 10) || 0;
  updateModalGallery();
});
modalVariants.addEventListener("click", (e) => {
  const chip = e.target.closest("[data-var-label]");
  if (!chip || chip.disabled) return;
  const lbl = chip.dataset.varLabel;
  if (modalSelectedVariants.has(lbl)) modalSelectedVariants.delete(lbl);
  else modalSelectedVariants.add(lbl);
  renderModalVariants();
});

modalAddBtn.addEventListener("click", () => {
  if (!modalProduct || modalProduct.qty <= 0) return;
  const p = modalProduct;
  const vars = p.variants || [];
  if (vars.length > 0) {
    const chosen = vars.filter((v) => v.qty > 0 && modalSelectedVariants.has(v.label));
    if (chosen.length === 0) return;
    chosen.forEach((v) => addToCart(`${p.id}::${v.label}`));
    closeProductModal();
    return;
  }
  const id = p.id;
  closeProductModal();
  addToCart(id);
});

// Touch swipe support on mobile gallery
modalGallery.addEventListener("touchstart", (e) => {
  if (e.touches && e.touches.length === 1) {
    touchStartX = e.touches[0].clientX;
  }
}, { passive: true });
modalGallery.addEventListener("touchend", (e) => {
  if (!e.changedTouches || e.changedTouches.length === 0) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  if (Math.abs(dx) >= 40) {
    stepModalPhoto(dx < 0 ? 1 : -1);
  }
}, { passive: true });

// Keyboard controls when modal is open
document.addEventListener("keydown", (e) => {
  if (productModal.classList.contains("hidden")) return;
  if (e.key === "Escape") closeProductModal();
  if (e.key === "ArrowLeft") stepModalPhoto(-1);
  if (e.key === "ArrowRight") stepModalPhoto(1);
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

if (inStockOnlyEl) {
  inStockOnlyEl.addEventListener("change", () => {
    currentPage = 1;
    render();
  });
}

resetFiltersBtn.addEventListener("click", () => {
  searchInput.value = "";
  activeCategory = "all";
  activeSeries = "all";
  if (inStockOnlyEl) inStockOnlyEl.checked = false;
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
