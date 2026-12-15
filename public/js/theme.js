(function () {
  const KEY = "stadtapp.theme";
  const button = document.querySelector("[data-theme-toggle]");
  function applyTheme(theme) {
    const dark = theme === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.querySelectorAll("[data-theme-toggle]").forEach((el) => {
      el.setAttribute("aria-pressed", String(dark));
      el.title = dark ? "Light Mode aktivieren" : "Dark Mode aktivieren";
      el.innerHTML = '<span class="theme-toggle-icon" aria-hidden="true">' + (dark ? "☀" : "☾") + '</span><span class="btn-label">' + (dark ? "Light Mode" : "Dark Mode") + '</span>';
    });
  }
  applyTheme(localStorage.getItem(KEY) || "light");
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-theme-toggle]")) return;
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    localStorage.setItem(KEY, next);
    applyTheme(next);
  });
  window.addEventListener("storage", (event) => { if (event.key === KEY) applyTheme(event.newValue || "light"); });
})();