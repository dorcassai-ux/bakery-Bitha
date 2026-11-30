"use strict";

/* Shop page. Shared helpers ($, money, esc, api, userReady) come from common.js */

const PRODUCTS_URL = "/api/products";
const CART_KEY = "bitha_cart";
const MAX_QTY = 20;

/* ---------- Elements ---------- */
const grid = $("#product-grid");
const filtersEl = $("#filters");
const searchEl = $("#search");
const statusEl = $("#status");
const countEl = $("#tray-count");
const openBtn = $("#open-tray");
const closeBtn = $("#close-tray");
const tray = $("#tray");
const trayCart = $("#tray-cart");
const trayDone = $("#tray-done");
const linesEl = $("#tray-lines");
const emptyEl = $("#tray-empty");
const footerEl = $("#tray-footer");
const totalEl = $("#tray-total");
const loginPrompt = $("#login-prompt");
const form = $("#order-form");
const submitBtn = form.querySelector('button[type="submit"]');
const addressField = $("#address-field");
const addressInput = form.elements.namedItem("address");
const errorEl = $("#form-error");

/* ---------- State ---------- */
let products = [];
let cart = readStorage(CART_KEY, {}); // { productId: quantity }
let category = "All";
let query = "";
let currentUser = null;

/* ---------- Helpers ---------- */
function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the tray still works for this visit */
  }
}

const findProduct = (id) => products.find((p) => String(p.id) === String(id));

function cartLines() {
  return Object.entries(cart)
    .map(([id, qty]) => ({ product: findProduct(id), qty }))
    .filter((line) => line.product);
}

const cartTotal = () =>
  cartLines().reduce((sum, { product, qty }) => sum + product.price * qty, 0);

function fillContact() {
  if (!currentUser) return;
  form.elements.namedItem("name").value = currentUser.name;
  form.elements.namedItem("phone").value = currentUser.phone;
}

/* ---------- Loading products ---------- */
async function loadProducts() {
  statusEl.textContent = "Loading the menu…";
  try {
    products = await api(PRODUCTS_URL);

    // Drop anything in the saved tray that is no longer on the menu
    for (const id of Object.keys(cart)) {
      if (!findProduct(id)) delete cart[id];
    }
    writeStorage(CART_KEY, cart);

    statusEl.textContent = "";
    renderFilters();
    renderGrid();
    renderCount();
    renderTray();
  } catch (error) {
    console.error("Could not load products:", error);
    grid.innerHTML = "";
    statusEl.innerHTML =
      'We couldn\'t load the menu. <button type="button" class="link-btn" id="retry">Try again</button>';
  }
}

statusEl.addEventListener("click", (event) => {
  if (event.target.id === "retry") loadProducts();
});

/* ---------- Menu ---------- */
function renderFilters() {
  const categories = ["All", ...new Set(products.map((p) => p.category))];
  if (!categories.includes(category)) category = "All";
  filtersEl.innerHTML = categories
    .map(
      (name) =>
        `<button type="button" class="chip" data-category="${esc(name)}" aria-pressed="${name === category}">${esc(name)}</button>`
    )
    .join("");
}

filtersEl.addEventListener("click", (event) => {
  const chip = event.target.closest("[data-category]");
  if (!chip) return;
  category = chip.dataset.category;
  renderFilters();
  renderGrid();
  filtersEl.querySelector('[aria-pressed="true"]').focus();
});

searchEl.addEventListener("input", () => {
  query = searchEl.value;
  renderGrid();
});

function visibleProducts() {
  const q = query.trim().toLowerCase();
  return products.filter(
    (p) =>
      (category === "All" || p.category === category) &&
      (!q || `${p.name} ${p.description}`.toLowerCase().includes(q))
  );
}

function stepperHTML(id, qty, name) {
  return `
    <div class="stepper" role="group" aria-label="Quantity of ${esc(name)}">
      <button type="button" data-action="dec" data-id="${esc(id)}" aria-label="Remove one ${esc(name)}">&minus;</button>
      <span aria-live="polite">${qty}</span>
      <button type="button" data-action="inc" data-id="${esc(id)}" aria-label="Add one ${esc(name)}">+</button>
    </div>`;
}

function actionHTML(product) {
  if (!product.available) {
    return '<button type="button" class="btn" disabled>Sold out</button>';
  }
  const qty = cart[product.id] || 0;
  if (qty > 0) return stepperHTML(product.id, qty, product.name);
  return `<button type="button" class="btn primary" data-action="add" data-id="${esc(product.id)}">Add to tray</button>`;
}

function cardHTML(product) {
  const tile = product.image
    ? `<img src="${esc(product.image)}" alt="${esc(product.name)}" loading="lazy">`
    : `<span class="emoji" aria-hidden="true">${esc(product.emoji || "🍞")}</span>`;

  return `
    <article class="card" data-card="${esc(product.id)}">
      <div class="tile tint-${esc(product.tint || "butter")}">${tile}</div>
      <div class="card-body">
        <h3>${esc(product.name)}</h3>
        <p class="desc">${esc(product.description)}</p>
        <div class="card-foot">
          <span class="price">${money(product.price)}</span>
          <div class="card-action">${actionHTML(product)}</div>
        </div>
      </div>
    </article>`;
}

function renderGrid() {
  const list = visibleProducts();
  grid.innerHTML = list.length
    ? list.map(cardHTML).join("")
    : '<p class="empty">Nothing matches that search. Try another word or choose All.</p>';
}

// Update one card without re-rendering the grid, so keyboard focus is kept
function refreshCard(id, focusAction) {
  const card = grid.querySelector(`[data-card="${CSS.escape(String(id))}"]`);
  if (!card) return;
  card.querySelector(".card-action").innerHTML = actionHTML(findProduct(id));
  if (focusAction) {
    const target =
      card.querySelector(`[data-action="${focusAction}"]`) || card.querySelector("button");
    if (target) target.focus();
  }
}

grid.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  const qty = cart[id] || 0;

  setQty(id, action === "dec" ? qty - 1 : qty + 1);

  const stillInTray = (cart[id] || 0) > 0;
  refreshCard(id, action === "dec" ? (stillInTray ? "dec" : "add") : "inc");
});

/* ---------- Tray ---------- */
function setQty(id, qty) {
  if (qty <= 0) delete cart[id];
  else cart[id] = Math.min(qty, MAX_QTY);
  writeStorage(CART_KEY, cart);
  renderCount();
  renderTray();
}

function renderCount() {
  const items = Object.values(cart).reduce((sum, qty) => sum + qty, 0);
  countEl.textContent = items;
  openBtn.setAttribute("aria-label", `Open your tray, ${items} ${items === 1 ? "item" : "items"}`);
}

function renderTray() {
  const lines = cartLines();
  const isEmpty = lines.length === 0;

  linesEl.innerHTML = lines
    .map(
      ({ product, qty }) => `
        <li class="line">
          <div class="line-info">
            <span class="line-name">${esc(product.name)}</span>
            <span class="line-price">${money(product.price)} each</span>
          </div>
          ${stepperHTML(product.id, qty, product.name)}
          <span class="line-total">${money(product.price * qty)}</span>
        </li>`
    )
    .join("");

  emptyEl.hidden = !isEmpty;
  footerEl.hidden = isEmpty;
  totalEl.textContent = money(cartTotal());

  // Only logged-in customers can place an order
  form.hidden = !currentUser;
  loginPrompt.hidden = Boolean(currentUser);
}

linesEl.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  const qty = cart[id] || 0;

  setQty(id, action === "dec" ? qty - 1 : qty + 1);
  refreshCard(id);

  const next = linesEl.querySelector(`[data-id="${CSS.escape(id)}"][data-action="${action}"]`);
  (next || closeBtn).focus();
});

function showCartView() {
  trayCart.hidden = false;
  trayDone.hidden = true;
}

openBtn.addEventListener("click", () => {
  showCartView();
  errorEl.textContent = "";
  renderTray();
  tray.showModal();
});

closeBtn.addEventListener("click", () => tray.close());
$("#done-close").addEventListener("click", () => tray.close());

// Clicking the dimmed area outside the tray closes it
tray.addEventListener("click", (event) => {
  if (event.target === tray) tray.close();
});

/* ---------- Order form ---------- */
form.addEventListener("change", (event) => {
  if (event.target.name !== "fulfilment") return;
  const delivery = event.target.value === "Delivery";
  addressField.hidden = !delivery;
  addressInput.required = delivery;
});

function showError(message, field) {
  errorEl.textContent = message;
  if (field) field.focus();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errorEl.textContent = "";

  const data = new FormData(form);
  const name = data.get("name").trim();
  const phone = data.get("phone").trim();
  const fulfilment = data.get("fulfilment");
  const address = (data.get("address") || "").trim();
  const note = (data.get("note") || "").trim();
  const lines = cartLines();

  if (!lines.length) return showError("Add something to your tray first.");
  if (!name) return showError("Enter your name so we know who the order is for.", form.elements.namedItem("name"));
  if (phone.replace(/\D/g, "").length < 9) {
    return showError("Enter a phone number we can reach, with at least 9 digits.", form.elements.namedItem("phone"));
  }
  if (fulfilment === "Delivery" && !address) {
    return showError("Enter a delivery address.", addressInput);
  }

  submitBtn.disabled = true;
  try {
    const { order } = await api("/api/orders", {
      method: "POST",
      body: {
        items: lines.map(({ product, qty }) => ({ id: product.id, qty })),
        fulfilment,
        address,
        note,
        name,
        phone,
      },
    });

    cart = {};
    writeStorage(CART_KEY, cart);
    form.reset();
    fillContact();
    addressField.hidden = true;
    addressInput.required = false;

    renderCount();
    renderTray();
    renderGrid();
    showConfirmation(order);
  } catch (error) {
    if (error.status === 401) {
      currentUser = null;
      renderTray();
    }
    showError(error.message);
  } finally {
    submitBtn.disabled = false;
  }
});

function showConfirmation(order) {
  $("#done-title").textContent = `Order ${order.number} placed`;
  $("#done-message").textContent =
    `Thank you, ${order.contact_name}. We'll call ${order.contact_phone} to confirm your ` +
    `${order.fulfilment.toLowerCase()} order. You can follow it under My orders.`;
  $("#done-total").textContent = money(order.total);
  trayCart.hidden = true;
  trayDone.hidden = false;
  $("#done-close").focus();
}

/* ---------- Start ---------- */
renderCount();
loadProducts();
userReady.then((user) => {
  currentUser = user;
  fillContact();
  renderTray();
});
