"use strict";

// Only allow redirects to pages on this site
const next = (() => {
  const target = new URLSearchParams(location.search).get("next") || "/";
  return target.startsWith("/") && !target.startsWith("//") && !target.startsWith("/\\") ? target : "/";
})();

userReady.then((user) => {
  if (user) location.replace(next);
});

function bind(formId, path) {
  const form = document.getElementById(formId);
  const errorEl = form.querySelector(".error");
  const button = form.querySelector('button[type="submit"]');

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    errorEl.textContent = "";
    button.disabled = true;
    try {
      await api(path, { method: "POST", body: Object.fromEntries(new FormData(form)) });
      location.href = next;
    } catch (error) {
      errorEl.textContent = error.message;
      button.disabled = false;
    }
  });
}

bind("login-form", "/api/login");
bind("register-form", "/api/register");
