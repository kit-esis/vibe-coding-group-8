(function () {
  "use strict";

  const city = window.CITY;

  // ---------- Hilfsfunktionen ----------
  const $ = (sel) => document.querySelector(sel);

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  async function api(method, url, body) {
    const res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Fehler ${res.status}`);
    return data;
  }

  let toastTimer;
  function toast(message, type) {
    const el = $("#toast");
    el.textContent = message;
    el.className = "toast" + (type === "error" ? " error" : "");
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
  }

  // ---------- Karte ----------
  const map = L.map("map", { center: city.center, zoom: city.zoom, zoomControl: true });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende'
  }).addTo(map);

  window.addEventListener("resize", () => map.invalidateSize());

  // Leaflet-Standardmarker aus unserem eigenen Server laden
  L.Icon.Default.imagePath = "/vendor/leaflet/images/";

  // ---------- POIs ----------
  const state = {
    categories: new Map(), // id -> Kategorie
    hiddenCategories: new Set(JSON.parse(localStorage.getItem("stadtapp.hiddenCategories") || "[]")),
    pois: new Map(),     // id -> POI
    markers: new Map(),  // id -> Leaflet-Marker
    picking: false,
    editingId: null,     // null = neuer POI
    newPosition: null,
    tempMarker: null
  };

  const DEFAULT_CATEGORY = { id: "sonstiges", name: "Sonstiges", color: "#546e7a", icon: "📍" };

  function categoryOf(poi) {
    return state.categories.get(poi.categoryId) || state.categories.get("sonstiges") || DEFAULT_CATEGORY;
  }

  function categoryIcon(cat) {
    return L.divIcon({
      className: "poi-pin",
      html: `<div class="pin" style="--c:${escapeHtml(cat.color)}"><span>${escapeHtml(cat.icon)}</span></div>`,
      iconSize: [34, 42],
      iconAnchor: [17, 42],
      popupAnchor: [0, -38]
    });
  }

  function categoryBadge(cat) {
    return `<span class="cat-badge" style="--c:${escapeHtml(cat.color)}">${escapeHtml(cat.icon)} ${escapeHtml(cat.name)}</span>`;
  }

  function popupHtml(poi) {
    const author = poi.author ? `<div class="meta">von ${escapeHtml(poi.author)}</div>` : "";
    const address = poi.address ? `<div class="meta">📍 ${escapeHtml(poi.address)}</div>` : "";
    const desc = poi.description ? `<p>${escapeHtml(poi.description)}</p>` : "";
    return `
      <div class="poi-popup">
        ${categoryBadge(categoryOf(poi))}
        <h3>${escapeHtml(poi.title)}</h3>
        ${desc}
        ${address}
        ${author}
        <div class="actions">
          <button type="button" class="btn btn-sm btn-route" data-action="route-to" data-kind="poi" data-id="${poi.id}">Route hierher</button>
        </div>
        <div class="actions">
          <button type="button" class="btn btn-ghost btn-sm" data-action="edit-poi" data-id="${poi.id}">Bearbeiten</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="delete-poi" data-id="${poi.id}">Löschen</button>
        </div>
      </div>`;
  }

  function renderPoi(poi) {
    state.pois.set(poi.id, poi);
    let marker = state.markers.get(poi.id);
    if (!marker) {
      marker = L.marker([poi.lat, poi.lng], { title: poi.title });
      state.markers.set(poi.id, marker);
    } else {
      marker.setLatLng([poi.lat, poi.lng]);
    }
    marker.options.title = poi.title;
    marker.setIcon(categoryIcon(categoryOf(poi)));
    marker.bindPopup(popupHtml(poi), { maxWidth: 300 });
    updateMarkerVisibility(poi.id);
    renderFilterList();
    renderList();
    return marker;
  }

  function isPoiVisible(poi) {
    return !state.hiddenCategories.has(categoryOf(poi).id);
  }

  function updateMarkerVisibility(id) {
    const poi = state.pois.get(id);
    const marker = state.markers.get(id);
    if (!poi || !marker) return;
    if (isPoiVisible(poi)) marker.addTo(map);
    else map.removeLayer(marker);
  }

  function removePoi(id) {
    const marker = state.markers.get(id);
    if (marker) map.removeLayer(marker);
    state.markers.delete(id);
    state.pois.delete(id);
    renderFilterList();
    renderList();
  }

  async function loadPois() {
    try {
      const [categories, pois] = await Promise.all([api("GET", "/api/categories"), api("GET", "/api/pois")]);
      categories.forEach((c) => state.categories.set(c.id, c));
      fillCategorySelect();
      pois.forEach(renderPoi);
      applyFilter();
    } catch (err) {
      toast("POIs konnten nicht geladen werden.", "error");
    }
  }

  // ---------- Stelle auf der Karte wählen ----------
  const btnNew = $("#btn-new-poi");

  function startPicking() {
    map.closePopup();
    state.picking = true;
    btnNew.classList.add("active");
    $("#map").classList.add("picking");
    $("#pick-hint").hidden = false;
  }

  function stopPicking() {
    state.picking = false;
    btnNew.classList.remove("active");
    $("#map").classList.remove("picking");
    $("#pick-hint").hidden = true;
  }

  btnNew.addEventListener("click", () => (state.picking ? stopPicking() : startPicking()));

  map.on("click", (e) => {
    if (!state.picking) return;
    stopPicking();
    openForm(null, e.latlng);
  });

  // ---------- Formular ----------
  const modal = $("#poi-modal");
  const form = $("#poi-form");
  const addressInput = form.elements.address;
  const addressStatus = $("#address-status");
  let addressRequest = 0;

  // Adresse zur Position: zuerst über unseren Server, notfalls direkt bei Nominatim
  async function reverseGeocode(latlng) {
    try {
      const { address } = await api("GET", `/api/geocode/reverse?lat=${latlng.lat}&lng=${latlng.lng}`);
      return address;
    } catch (err) {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${latlng.lat}&lon=${latlng.lng}`;
      const res = await fetch(url, { headers: { "Accept-Language": "de,es,en" } });
      if (!res.ok) throw new Error("Nominatim nicht erreichbar");
      const data = await res.json();
      return data.display_name || "";
    }
  }

  async function prefillAddress(latlng) {
    const requestId = ++addressRequest;
    addressInput.dataset.userEdited = "";
    addressStatus.textContent = "(wird ermittelt …)";
    try {
      const address = await reverseGeocode(latlng);
      // Nicht überschreiben, wenn inzwischen selbst etwas eingetragen wurde
      if (requestId === addressRequest && !addressInput.dataset.userEdited) {
        addressInput.value = address || "";
      }
      if (requestId === addressRequest) addressStatus.textContent = address ? "" : "(keine Adresse gefunden)";
    } catch (err) {
      if (requestId === addressRequest) addressStatus.textContent = "(automatisch nicht möglich)";
    }
  }

  addressInput.addEventListener("input", () => { addressInput.dataset.userEdited = "1"; });

  function openForm(poi, latlng) {
    form.reset();
    $("#poi-form-error").hidden = true;
    addressStatus.textContent = "";
    state.editingId = poi ? poi.id : null;
    state.newPosition = poi ? null : latlng;

    $("#poi-form-title").textContent = poi ? "POI bearbeiten" : "Neuer POI";

    if (poi) {
      form.elements.title.value = poi.title;
      form.elements.description.value = poi.description || "";
      form.elements.address.value = poi.address || "";
      form.elements.author.value = poi.author || "";
      form.elements.categoryId.value = categoryOf(poi).id;
    } else {
      form.elements.categoryId.value = localStorage.getItem("stadtapp.lastCategory") || "sehenswuerdigkeit";
      if (!form.elements.categoryId.value) form.elements.categoryId.selectedIndex = 0;
      // Zuletzt verwendeten Namen vorschlagen
      form.elements.author.value = localStorage.getItem("stadtapp.author") || "";
      state.tempMarker = L.marker(latlng, { opacity: 0.6 }).addTo(map);
      prefillAddress(latlng);
    }

    modal.hidden = false;
    setTimeout(() => form.elements.title.focus(), 50);
  }

  function closeForm() {
    modal.hidden = true;
    addressRequest++;
    if (state.tempMarker) {
      map.removeLayer(state.tempMarker);
      state.tempMarker = null;
    }
    state.editingId = null;
    state.newPosition = null;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = $("#poi-form-error");
    const payload = {
      title: form.elements.title.value.trim(),
      description: form.elements.description.value.trim(),
      address: form.elements.address.value.trim(),
      author: form.elements.author.value.trim(),
      categoryId: form.elements.categoryId.value
    };
    if (!payload.title) {
      errorEl.textContent = "Bitte einen Titel angeben.";
      errorEl.hidden = false;
      form.elements.title.focus();
      return;
    }

    const submit = $("#poi-submit");
    submit.disabled = true;
    try {
      let poi;
      const editingId = state.editingId;
      if (editingId) {
        poi = await api("PUT", `/api/pois/${editingId}`, payload);
      } else {
        poi = await api("POST", "/api/pois", { ...payload, lat: state.newPosition.lat, lng: state.newPosition.lng });
      }
      if (payload.author) localStorage.setItem("stadtapp.author", payload.author);
      localStorage.setItem("stadtapp.lastCategory", payload.categoryId);
      // Ausgeblendete Kategorie wieder einblenden, damit der neue POI sichtbar ist
      if (state.hiddenCategories.delete(payload.categoryId)) saveHiddenCategories();
      closeForm();
      const marker = renderPoi(poi);
      applyFilter();
      marker.openPopup();
      toast(editingId ? "POI gespeichert." : "POI angelegt.");
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });

  // ---------- Sicherheitsabfrage ----------
  function confirmDialog(text) {
    return new Promise((resolve) => {
      const el = $("#confirm-modal");
      $("#confirm-text").textContent = text;
      el.hidden = false;
      const done = (answer) => {
        el.hidden = true;
        el.removeEventListener("click", onClick);
        document.removeEventListener("keydown", onKey);
        resolve(answer);
      };
      const onClick = (e) => {
        const action = e.target.closest("[data-action]")?.dataset.action;
        if (action === "confirm-yes") done(true);
        if (action === "confirm-no") done(false);
      };
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      el.addEventListener("click", onClick);
      document.addEventListener("keydown", onKey);
      el.querySelector('[data-action="confirm-no"].btn').focus();
    });
  }

  async function deletePoi(id) {
    const poi = state.pois.get(id);
    if (!poi) return;
    const ok = await confirmDialog(`„${poi.title}“ wirklich löschen?`);
    if (!ok) return;
    try {
      await api("DELETE", `/api/pois/${id}`);
      removePoi(id);
      toast("POI gelöscht.");
    } catch (err) {
      toast(err.message, "error");
    }
  }

  // ---------- Kategorien & Filter ----------
  function fillCategorySelect() {
    const select = $("#poi-category");
    select.innerHTML = [...state.categories.values()]
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`)
      .join("");
  }

  function saveHiddenCategories() {
    localStorage.setItem("stadtapp.hiddenCategories", JSON.stringify([...state.hiddenCategories]));
  }

  function applyFilter() {
    for (const id of state.pois.keys()) updateMarkerVisibility(id);
    const badge = $("#filter-badge");
    const hidden = [...state.hiddenCategories].filter((id) => state.categories.has(id)).length;
    badge.hidden = hidden === 0;
    badge.textContent = String(state.categories.size - hidden);
    renderFilterList();
    renderList();
    document.dispatchEvent(new CustomEvent("stadtapp:filter"));
  }

  function renderFilterList() {
    const list = $("#filter-list");
    if (!list) return;
    const counts = {};
    for (const poi of state.pois.values()) {
      const id = categoryOf(poi).id;
      counts[id] = (counts[id] || 0) + 1;
    }
    list.innerHTML = [...state.categories.values()].map((c) => `
      <li>
        <label>
          <input type="checkbox" data-category="${escapeHtml(c.id)}" ${state.hiddenCategories.has(c.id) ? "" : "checked"}>
          <span class="cat-dot" style="--c:${escapeHtml(c.color)}">${escapeHtml(c.icon)}</span>
          <span class="cat-name">${escapeHtml(c.name)}</span>
          <span class="cat-count">${counts[c.id] || 0}</span>
        </label>
      </li>`).join("");
  }

  $("#btn-filter").addEventListener("click", () => setPanel("filter"));

  $("#filter-list").addEventListener("change", (e) => {
    const id = e.target.dataset.category;
    if (!id) return;
    if (e.target.checked) state.hiddenCategories.delete(id);
    else state.hiddenCategories.add(id);
    saveHiddenCategories();
    applyFilter();
  });

  // ---------- Fenster (Panels) ----------
  const isMobile = () => window.matchMedia("(max-width: 720px)").matches;
  const panels = {
    list: { panel: "#list-panel", button: "#btn-list" },
    filter: { panel: "#filter-panel", button: "#btn-filter" },
    route: { panel: "#route-panel" }
  };

  function setPanel(name, open) {
    const cfg = panels[name];
    const panel = $(cfg.panel);
    const show = open ?? panel.hidden;
    // Auf dem Smartphone immer nur ein Fenster gleichzeitig
    if (show && isMobile()) {
      for (const other of Object.keys(panels)) if (other !== name) setPanel(other, false);
    }
    panel.hidden = !show;
    const btn = $(cfg.button);
    if (btn) {
      btn.setAttribute("aria-expanded", String(show));
      btn.classList.toggle("active", show);
    }
  }

  // ---------- Zu einem Ort springen ----------
  function focusPoi(id) {
    const poi = state.pois.get(id);
    const marker = state.markers.get(id);
    if (!poi || !marker) return;
    if (!isPoiVisible(poi)) {
      // Ausgeblendete Kategorie für diesen Ort wieder einblenden
      state.hiddenCategories.delete(categoryOf(poi).id);
      saveHiddenCategories();
      applyFilter();
    }
    if (isMobile()) setPanel("list", false);
    const zoom = Math.max(map.getZoom(), 17);
    map.flyTo([poi.lat, poi.lng], zoom, { duration: 0.6 });
    map.once("moveend", () => marker.openPopup());
  }

  // ---------- Liste ----------
  function sortedPois() {
    return [...state.pois.values()].sort((a, b) => a.title.localeCompare(b.title, "de"));
  }

  function poiItemHtml(poi, action) {
    const cat = categoryOf(poi);
    const sub = [cat.name, poi.address].filter(Boolean).join(" · ");
    return `
      <button type="button" class="poi-list-item" data-action="${action}" data-id="${escapeHtml(poi.id)}">
        <span class="cat-dot" style="--c:${escapeHtml(cat.color)}">${escapeHtml(cat.icon)}</span>
        <span class="item-text">
          <span class="item-title">${escapeHtml(poi.title)}</span>
          <span class="item-sub">${escapeHtml(sub)}</span>
        </span>
      </button>`;
  }

  function renderList() {
    const list = $("#poi-list");
    if (!list) return;
    const all = sortedPois();
    const visible = all.filter(isPoiVisible);
    $("#list-count").textContent = `(${visible.length})`;
    list.innerHTML = visible.length
      ? visible.map((p) => `<li>${poiItemHtml(p, "focus-poi")}</li>`).join("")
      : `<li class="empty">${all.length ? "Keine Orte in den gewählten Kategorien." : "Noch keine Orte angelegt. Mit „Neuer POI“ legst du den ersten an."}</li>`;
    const hidden = all.length - visible.length;
    const note = $("#list-hidden-note");
    note.hidden = hidden === 0;
    note.textContent = `${hidden} ${hidden === 1 ? "Ort ist" : "Orte sind"} durch den Filter ausgeblendet.`;
  }

  $("#btn-list").addEventListener("click", () => setPanel("list"));

  // ---------- Suche ----------
  const searchInput = $("#search-input");
  const searchResults = $("#search-results");
  const search = { timer: null, request: 0, items: [], selected: -1, marker: null };

  function normalize(text) {
    return String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  function searchPois(query) {
    const q = normalize(query);
    return sortedPois()
      .filter((p) => normalize([p.title, p.description, p.address, categoryOf(p).name].join(" ")).includes(q))
      .slice(0, 8);
  }

  function showSearchResults(query, pois, addresses, addressState) {
    search.items = [
      ...pois.map((p) => ({ kind: "poi", id: p.id })),
      ...addresses.map((a) => ({ kind: "address", data: a }))
    ];
    search.selected = -1;
    let html = `<div class="search-group-title">Meine Orte</div>`;
    html += pois.length
      ? pois.map((p, i) => poiItemHtml(p, "search-select").replace('class="poi-list-item"', `class="search-item" data-index="${i}"`)).join("")
      : `<div class="search-empty">Keine passenden Orte.</div>`;
    html += `<div class="search-group-title">Adressen</div>`;
    if (addressState === "loading") html += `<div class="search-empty">Suche läuft …</div>`;
    else if (addressState === "error") html += `<div class="search-empty">Adresssuche gerade nicht verfügbar.</div>`;
    else if (!addresses.length) html += `<div class="search-empty">Keine Adressen in ${escapeHtml(city.name)} gefunden.</div>`;
    else {
      html += addresses.map((a, j) => `
        <button type="button" class="search-item" data-action="search-select" data-index="${pois.length + j}">
          <span class="addr-dot" aria-hidden="true">📍</span>
          <span class="item-text">
            <span class="item-title">${escapeHtml(a.name)}</span>
            <span class="item-sub">${escapeHtml(a.address)}</span>
          </span>
        </button>`).join("");
    }
    searchResults.innerHTML = html;
    searchResults.hidden = false;
    searchInput.setAttribute("aria-expanded", "true");
  }

  function hideSearchResults() {
    searchResults.hidden = true;
    searchInput.setAttribute("aria-expanded", "false");
  }

  async function runSearch() {
    const query = searchInput.value.trim();
    if (query.length < 2) return hideSearchResults();
    const requestId = ++search.request;
    const pois = searchPois(query);
    showSearchResults(query, pois, [], "loading");
    try {
      const addresses = await api("GET", `/api/geocode/search?q=${encodeURIComponent(query)}`);
      if (requestId !== search.request) return;
      showSearchResults(query, pois, addresses, "done");
    } catch (err) {
      if (requestId !== search.request) return;
      showSearchResults(query, pois, [], "error");
    }
  }

  function addressPopupHtml(a) {
    return `
      <div class="poi-popup">
        <h3>${escapeHtml(a.name)}</h3>
        <div class="meta">📍 ${escapeHtml(a.address)}</div>
        <div class="actions">
          <button type="button" class="btn btn-sm btn-route" data-action="route-to" data-kind="search">Route hierher</button>
        </div>
      </div>`;
  }

  function clearSearchMarker() {
    if (search.marker) map.removeLayer(search.marker);
    search.marker = null;
  }

  function selectSearchItem(index) {
    const item = search.items[index];
    if (!item) return;
    hideSearchResults();
    searchInput.blur();
    clearSearchMarker();
    if (item.kind === "poi") {
      searchInput.value = state.pois.get(item.id)?.title || searchInput.value;
      focusPoi(item.id);
    } else {
      const a = item.data;
      searchInput.value = a.name;
      search.marker = L.marker([a.lat, a.lng], {
        icon: L.divIcon({ className: "search-pin", html: "📌", iconSize: [30, 30], iconAnchor: [8, 30], popupAnchor: [6, -28] })
      }).addTo(map).bindPopup(addressPopupHtml(a), { maxWidth: 300 });
      search.marker.searchResult = a;
      search.marker.on("popupclose", () => {
        // Suchmarker verschwindet, wenn sein Popup geschlossen wird (außer bei aktiver Route)
        if (!search.marker?.keep) setTimeout(clearSearchMarker, 0);
      });
      map.flyTo([a.lat, a.lng], Math.max(map.getZoom(), 17), { duration: 0.6 });
      map.once("moveend", () => search.marker && search.marker.openPopup());
    }
  }

  function moveSelection(delta) {
    const buttons = [...searchResults.querySelectorAll(".search-item")];
    if (!buttons.length) return;
    search.selected = (search.selected + delta + buttons.length) % buttons.length;
    buttons.forEach((b, i) => b.classList.toggle("selected", i === search.selected));
    buttons[search.selected].scrollIntoView({ block: "nearest" });
  }

  searchInput.addEventListener("input", () => {
    clearTimeout(search.timer);
    search.timer = setTimeout(runSearch, 450);
  });
  searchInput.addEventListener("focus", () => { if (searchInput.value.trim().length >= 2) runSearch(); });
  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSelection(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSelection(-1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const buttons = [...searchResults.querySelectorAll(".search-item")];
      const btn = buttons[search.selected >= 0 ? search.selected : 0];
      if (btn) selectSearchItem(Number(btn.dataset.index));
    } else if (e.key === "Escape") { hideSearchResults(); searchInput.blur(); }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) hideSearchResults();
  });

  // ---------- Formatierung ----------
  function formatDistance(m) {
    return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} km`;
  }

  function formatDuration(s) {
    const min = Math.max(1, Math.round(s / 60));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    return rest ? `${h} h ${rest} min` : `${h} h`;
  }

  const MODE_LABELS = { foot: "Zu Fuß", bike: "Fahrrad", car: "Auto" };

  async function fetchRoute(mode, latlngs) {
    const points = latlngs.map((p) => `${p.lat},${p.lng}`).join(";");
    return api("GET", `/api/route?mode=${mode}&points=${encodeURIComponent(points)}`);
  }

  // ---------- Routenplanung ----------
  const route = {
    dest: null,
    mode: localStorage.getItem("stadtapp.routeMode") || "foot",
    origin: null,
    line: null,
    meMarker: null,
    request: 0
  };

  function getPosition() {
    return new Promise((resolve, reject) => {
      if (!("geolocation" in navigator)) {
        reject(new Error("Dein Browser unterstützt keine Standortbestimmung."));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(L.latLng(pos.coords.latitude, pos.coords.longitude)),
        (err) => {
          const messages = {
            1: "Du hast den Zugriff auf deinen Standort nicht erlaubt. Ohne Standort kann keine Route berechnet werden. Du kannst die Freigabe in den Einstellungen deines Browsers (bzw. unter macOS in den Ortungsdiensten) ändern und es dann erneut versuchen.",
            2: "Dein Standort konnte gerade nicht bestimmt werden. Bitte versuche es gleich noch einmal.",
            3: "Die Standortbestimmung hat zu lange gedauert. Bitte versuche es noch einmal."
          };
          reject(new Error(messages[err.code] || "Dein Standort konnte nicht bestimmt werden."));
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
      );
    });
  }

  function setRouteInfo(html) {
    $("#route-info").innerHTML = html;
  }

  function updateModeButtons(container, mode) {
    container.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  }

  function clearRouteLayers() {
    if (route.line) map.removeLayer(route.line);
    if (route.meMarker) map.removeLayer(route.meMarker);
    route.line = null;
    route.meMarker = null;
  }

  async function calculateRoute({ fit = true } = {}) {
    const requestId = ++route.request;
    updateModeButtons($("#route-panel"), route.mode);
    setRouteInfo(`<span class="muted">${route.origin ? "Route wird berechnet …" : "Standort wird bestimmt …"}</span>`);
    try {
      if (!route.origin) route.origin = await getPosition();
      if (requestId !== route.request) return;
      setRouteInfo(`<span class="muted">Route wird berechnet …</span>`);
      const result = await fetchRoute(route.mode, [route.origin, route.dest]);
      if (requestId !== route.request) return;

      clearRouteLayers();
      route.line = L.polyline(result.path, { color: "#1a73e8", weight: 6, opacity: 0.85 }).addTo(map);
      route.meMarker = L.marker(route.origin, {
        icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: "Dein Standort",
        zIndexOffset: 1000
      }).addTo(map).bindTooltip("Dein Standort");
      if (fit) map.fitBounds(route.line.getBounds(), { padding: [40, 40] });

      const far = map.distance(route.origin, L.latLng(city.center)) > 50000;
      setRouteInfo(`
        <div class="route-stats">
          <div><strong>${formatDistance(result.distance)}</strong><span>Entfernung</span></div>
          <div><strong>${formatDuration(result.duration)}</strong><span>geschätzte Dauer (${MODE_LABELS[route.mode]})</span></div>
        </div>
        ${far ? `<p class="note">Hinweis: Du bist gerade weit von ${escapeHtml(city.name)} entfernt, deshalb ist die Route sehr lang.</p>` : ""}`);
    } catch (err) {
      if (requestId !== route.request) return;
      setRouteInfo(`<p class="error">${escapeHtml(err.message)}</p>`);
    }
  }

  function startRoute(dest) {
    map.closePopup();
    hideTour?.();
    route.dest = dest;
    route.origin = null; // Standort bei jeder neuen Route neu bestimmen
    clearRouteLayers();
    $("#route-title").textContent = `Route nach ${dest.name}`;
    setPanel("route", true);
    calculateRoute();
  }

  function hideRoute() {
    route.request++;
    clearRouteLayers();
    route.dest = null;
    setPanel("route", false);
    if (search.marker) {
      search.marker.keep = false;
      clearSearchMarker();
    }
  }

  function routeFromPopup(target) {
    if (target.dataset.kind === "poi") {
      const poi = state.pois.get(target.dataset.id);
      if (poi) startRoute({ lat: poi.lat, lng: poi.lng, name: poi.title });
    } else if (search.marker) {
      const a = search.marker.searchResult;
      search.marker.keep = true;
      startRoute({ lat: a.lat, lng: a.lng, name: a.name });
    }
  }

  // Platzhalter, wird von den Touren überschrieben
  let hideTour = null;

  // ---------- Klicks (Popups, Modals, Hinweise) ----------
  document.addEventListener("click", (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const { action, id } = target.dataset;
    if (action === "edit-poi") {
      map.closePopup();
      openForm(state.pois.get(id));
    } else if (action === "delete-poi") {
      map.closePopup();
      deletePoi(id);
    } else if (action === "close-modal") {
      closeForm();
    } else if (action === "cancel-pick") {
      stopPicking();
    } else if (action === "close-filter") {
      setPanel("filter", false);
    } else if (action === "route-to") {
      routeFromPopup(target);
    } else if (action === "route-mode") {
      if (target.closest("#route-panel")) {
        route.mode = target.dataset.mode;
        localStorage.setItem("stadtapp.routeMode", route.mode);
        calculateRoute({ fit: false });
      }
    } else if (action === "close-route") {
      hideRoute();
    } else if (action === "close-list") {
      setPanel("list", false);
    } else if (action === "focus-poi") {
      focusPoi(id);
    } else if (action === "search-select") {
      selectSearchItem(Number(target.dataset.index));
    } else if (action === "filter-all") {
      state.hiddenCategories.clear();
      saveHiddenCategories();
      applyFilter();
    } else if (action === "filter-none") {
      state.categories.forEach((c) => state.hiddenCategories.add(c.id));
      saveHiddenCategories();
      applyFilter();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!modal.hidden) closeForm();
    else if (state.picking) stopPicking();
    else if (!$("#filter-panel").hidden) setPanel("filter", false);
    else if (!$("#list-panel").hidden) setPanel("list", false);
  });

  loadPois();

  window.stadtMap = map;
})();
