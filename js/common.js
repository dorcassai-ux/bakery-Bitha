"use strict";

/* Shared helpers used by every page */
const CURRENCY = "GH₵";

const $ = (selector) => document.querySelector(selector);

const money = (amount) => `${CURRENCY} ${Number(amount).toFixed(2)}`;

const esc = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const formatDate = (iso) =>
  new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

async function api(path, options = {}) {
  const init = { method: options.method || "GET", headers: {}, credentials: "same-origin" };
  if (options.body !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }

  let response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    /* empty or non-JSON body */
  }

  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong. Try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

/* Who is logged in? Resolves to the user object, or null */
const userReady = api("/api/me").then((data) => data.user).catch(() => null);

function renderNav(user) {
  const nav = $("#account-nav");
  if (!nav) return;

  if (!user) {
    nav.innerHTML = '<a href="/login">Log in</a>';
    return;
  }
  const link = user.role === "owner"
    ? '<a href="/owner">Owner dashboard</a>'
    : '<a href="/orders">My orders</a>';
  nav.innerHTML = `${link}<button type="button" class="link-btn" id="logout">Log out</button>`;
}

userReady.then(renderNav);

document.addEventListener("click", async (event) => {
  if (event.target.id !== "logout") return;
  try {
    await api("/api/logout", { method: "POST", body: {} });
  } finally {
    location.href = "/";
  }
});
