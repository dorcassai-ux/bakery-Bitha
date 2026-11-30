"use strict";

const listEl = $("#orders-list");
const statusEl = $("#orders-status");

function orderHTML(order) {
  const items = order.items
    .map((i) => `<li><span>${i.qty} &times; ${esc(i.name)}</span><span>${money(i.unit_price * i.qty)}</span></li>`)
    .join("");
  const where = order.fulfilment === "Delivery" ? `Delivery to ${esc(order.address)}` : "Pickup";

  return `
    <article class="order">
      <div class="order-head">
        <strong>${esc(order.number)}</strong>
        <span class="badge status-${esc(order.status.toLowerCase())}">${esc(order.status)}</span>
      </div>
      <p class="muted">Placed ${esc(formatDate(order.created_at))}. ${where}.</p>
      <ul class="order-items">${items}</ul>
      <p class="total-row"><span>Total</span><strong>${money(order.total)}</strong></p>
    </article>`;
}

userReady.then(async (user) => {
  if (!user) {
    location.replace("/login?next=/orders");
    return;
  }
  if (user.role === "owner") {
    location.replace("/owner");
    return;
  }

  try {
    const { orders } = await api("/api/orders");
    statusEl.textContent = orders.length ? "" : "You haven't placed an order yet.";
    listEl.innerHTML = orders.map(orderHTML).join("");
  } catch (error) {
    statusEl.textContent = error.message;
  }
});
