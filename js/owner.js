"use strict";

const STATUSES = ["New", "Preparing", "Ready", "Delivered", "Cancelled"];

const ordersEl = $("#owner-orders");
const ordersStatus = $("#orders-status");
const productsEl = $("#owner-products");
const form = $("#product-form");
const formTitle = $("#product-form-title");
const saveBtn = $("#product-save");
const cancelBtn = $("#product-cancel");
const msgEl = $("#product-msg");
const categoryList = $("#category-list");

let products = [];
let editingId = null;

/* ---------- Orders ---------- */
function orderHTML(order) {
  const items = order.items
    .map((i) => `<li><span>${i.qty} &times; ${esc(i.name)}</span><span>${money(i.unit_price * i.qty)}</span></li>`)
    .join("");
  const where = order.fulfilment === "Delivery" ? `Delivery to ${esc(order.address)}` : "Pickup";
  const note = order.note ? `<p class="muted">Note: ${esc(order.note)}</p>` : "";
  const options = STATUSES
    .map((s) => `<option value="${s}"${s === order.status ? " selected" : ""}>${s}</option>`)
    .join("");

  return `
    <article class="order">
      <div class="order-head">
        <strong>${esc(order.number)}</strong>
        <span class="badge status-${esc(order.status.toLowerCase())}">${esc(order.status)}</span>
      </div>
      <p>${esc(order.contact_name)}, <a href="tel:${esc(order.contact_phone)}">${esc(order.contact_phone)}</a></p>
      <p class="muted">${esc(formatDate(order.created_at))}. ${where}.</p>
      ${note}
      <ul class="order-items">${items}</ul>
      <p class="total-row"><span>Total</span><strong>${money(order.total)}</strong></p>
      <label class="field">Status
        <select data-order="${order.id}">${options}</select>
      </label>
    </article>`;
}

async function loadOrders() {
  try {
    const { orders } = await api("/api/orders");
    ordersStatus.textContent = orders.length ? "" : "No orders yet.";
    ordersEl.innerHTML = orders.map(orderHTML).join("");
  } catch (error) {
    ordersStatus.textContent = error.message;
  }
}

ordersEl.addEventListener("change", async (event) => {
  const select = event.target.closest("select[data-order]");
  if (!select) return;
  select.disabled = true;
  try {
    await api(`/api/orders/${select.dataset.order}`, { method: "PATCH", body: { status: select.value } });
    await loadOrders();
  } catch (error) {
    ordersStatus.textContent = error.message;
    select.disabled = false;
  }
});

/* ---------- Products ---------- */
function renderProducts() {
  productsEl.innerHTML = products
    .map(
      (p) => `
        <li class="prow">
          <span class="prow-emoji" aria-hidden="true">${esc(p.emoji)}</span>
          <div class="prow-info">
            <strong>${esc(p.name)}</strong>
            <span class="muted">${esc(p.category)}${p.available ? "" : ". Sold out"}</span>
          </div>
          <span>${money(p.price)}</span>
          <button type="button" class="btn" data-edit="${p.id}" aria-label="Edit ${esc(p.name)}">Edit</button>
        </li>`
    )
    .join("");

  const categories = [...new Set(products.map((p) => p.category))];
  categoryList.innerHTML = categories.map((c) => `<option value="${esc(c)}">`).join("");
}

async function loadProducts() {
  try {
    products = await api("/api/products");
    renderProducts();
  } catch (error) {
    msgEl.textContent = error.message;
  }
}

function resetForm() {
  editingId = null;
  form.reset();
  formTitle.textContent = "Add a product";
  saveBtn.textContent = "Add product";
  cancelBtn.hidden = true;
  msgEl.textContent = "";
}

productsEl.addEventListener("click", (event) => {
  const button = event.target.closest("[data-edit]");
  if (!button) return;
  const product = products.find((p) => String(p.id) === button.dataset.edit);
  if (!product) return;

  editingId = product.id;
  for (const key of ["name", "category", "price", "description", "emoji", "tint", "image"]) {
    form.elements.namedItem(key).value = product[key];
  }
  form.elements.namedItem("available").checked = product.available;
  formTitle.textContent = `Edit ${product.name}`;
  saveBtn.textContent = "Save changes";
  cancelBtn.hidden = false;
  msgEl.textContent = "";
  form.scrollIntoView({ behavior: "smooth", block: "start" });
  form.elements.namedItem("name").focus();
});

cancelBtn.addEventListener("click", resetForm);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  msgEl.textContent = "";

  const data = new FormData(form);
  const body = {
    name: data.get("name").trim(),
    category: data.get("category").trim(),
    price: Number(data.get("price")),
    description: data.get("description").trim(),
    emoji: data.get("emoji").trim(),
    tint: data.get("tint"),
    image: data.get("image").trim(),
    available: form.elements.namedItem("available").checked,
  };

  saveBtn.disabled = true;
  try {
    await api(editingId ? `/api/products/${editingId}` : "/api/products", {
      method: editingId ? "PUT" : "POST",
      body,
    });
    resetForm();
    await loadProducts();
  } catch (error) {
    msgEl.textContent = error.message;
  } finally {
    saveBtn.disabled = false;
  }
});

/* ---------- Start ---------- */
userReady.then((user) => {
  if (!user) {
    location.replace("/login?next=/owner");
    return;
  }
  if (user.role !== "owner") {
    location.replace("/");
    return;
  }
  loadOrders();
  loadProducts();
});
