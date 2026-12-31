(function () {
  "use strict";

  const city = window.CITY;
  const API = `/api/${city.id}`; // stadtbezogene Daten (POIs, Touren, Adresssuche)
  const storeKey = (name) => `stadtapp.${city.id}.${name}`;

  // ---------- Hilfsfunktionen ----------
  // Übersetzungen (aus lib/i18n.js, vom Server in die Seite geschrieben)
  const t = (key, vars = {}) => {
    const all = vars.city ? { ...(window.CITY_FORMS || {}), ...vars } : vars; // baskische Ortsformen
    return String((window.I18N || {})[key] ?? key).replace(/\{(\w+)\}/g, (_, n) => (all[n] ?? ""));
  };
  const locale = (window.LANG && window.LANG.locale) || "de-DE";
  const LANG_CODE = (window.LANG && window.LANG.code) || "de";
  const stopsLabel = (n) => (n === 1 ? t("tour.stops1") : t("tour.stopsN", { n }));
  const icon = (name) => `<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const spinner = (text) => `<div class="loading-line"><span class="spinner"></span>${escapeHtml(text)}</div>`;
  const $ = (sel) => document.querySelector(sel);
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const canHover = window.matchMedia("(hover: hover)").matches;

  // Ein- und Ausblenden mit kurzer Animation (CSS-Klasse .closing)
  function showEl(el) {
    el._closeId = (el._closeId || 0) + 1;
    el.classList.remove("closing");
    el.hidden = false;
  }
  function hideEl(el, onHidden) {
    if (!el || el.hidden || el.classList.contains("closing")) return;
    if (reduceMotion) { el.hidden = true; onHidden?.(); return; }
    const id = (el._closeId = (el._closeId || 0) + 1);
    el.classList.add("closing");
    setTimeout(() => {
      if (el._closeId !== id) return;
      el.classList.remove("closing");
      el.hidden = true;
      onHidden?.();
    }, 180);
  }
  const isShown = (el) => el && !el.hidden && !el.classList.contains("closing");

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
    if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
    return data;
  }

  let toastTimer;
  function toast(message, type) {
    const el = $("#toast");
    el.textContent = message;
    el.className = "toast" + (type === "error" ? " error" : "");
    showEl(el);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => hideEl(el), 3200);
  }

  // ---------- Karte ----------
  const map = L.map("map", { center: city.center, zoom: city.zoom, zoomControl: false });
  L.control.zoom({ position: "bottomright" }).addTo(map);

  // Kartenstile: Hell und Klassisch sind OpenStreetMap, Satellit sind Esri-Luftbilder
  // OSM verlangt einen Referer: Ohne ihn kommt statt der Kachel ein "403 Access blocked"-Bild.
  // Deshalb nirgends referrerpolicy="no-referrer" für diese Kacheln setzen (auch nicht bei den Vorschaubildern).
  const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' + t("map.contributors");
  const BASEMAPS = {
    // OSM-Kacheln, per CSS-Filter etwas heller und ruhiger, damit die Marker besser hervortreten
    light: {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      options: { maxZoom: 19, attribution: OSM_ATTR, className: "tiles-soft" }
    },
    osm: {
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      options: { maxZoom: 19, attribution: OSM_ATTR }
    },
    satellite: {
      url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      options: { maxZoom: 19, attribution: "&copy; Esri, Maxar, Earthstar Geographics · " + OSM_ATTR }
    }
  };
  let baseLayer = null;
  function setBasemap(name) {
    if (!BASEMAPS[name]) name = "light";
    if (baseLayer) map.removeLayer(baseLayer);
    baseLayer = L.tileLayer(BASEMAPS[name].url, BASEMAPS[name].options).addTo(map);
    baseLayer.bringToBack();
    $("#map").dataset.basemap = name;
    localStorage.setItem("stadtapp.basemap", name);
    document.querySelectorAll(".layer-option").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.basemap === name)));
  }
  // Vorschaubild: die Kachel über dem Stadtzentrum
  function basemapThumb(name, z = 14) {
    const [lat, lng] = city.center;
    const n = 2 ** z;
    const x = Math.floor(((lng + 180) / 360) * n);
    const rad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n);
    return L.Util.template(BASEMAPS[name].url, { z, x, y });
  }
  document.querySelectorAll(".layer-option").forEach((b) => {
    b.querySelector("img").src = basemapThumb(b.dataset.basemap);
  });
  setBasemap(localStorage.getItem("stadtapp.basemap") || "osm");

  const layerMenu = $("#layer-menu");
  $("#btn-layers").addEventListener("click", (e) => {
    e.stopPropagation();
    if (isShown(layerMenu)) hideEl(layerMenu);
    else showEl(layerMenu);
    $("#btn-layers").setAttribute("aria-expanded", String(isShown(layerMenu)));
  });
  layerMenu.addEventListener("click", (e) => {
    const opt = e.target.closest(".layer-option");
    if (!opt) return;
    setBasemap(opt.dataset.basemap);
    setTimeout(() => hideEl(layerMenu), 120);
    $("#btn-layers").setAttribute("aria-expanded", "false");
  });
  document.addEventListener("click", (e) => {
    if (isShown(layerMenu) && !e.target.closest("#layer-menu")) { hideEl(layerMenu); $("#btn-layers").setAttribute("aria-expanded", "false"); }
  });

  window.addEventListener("resize", () => map.invalidateSize());

  // Leaflet-Standardmarker aus unserem eigenen Server laden
  L.Icon.Default.imagePath = "/vendor/leaflet/images/";

  // ---------- POIs ----------
  const state = {
    categories: new Map(), // id -> Kategorie
    hiddenCategories: new Set(JSON.parse(localStorage.getItem("stadtapp.hiddenCategories") || "[]")),
    loaded: false,
    pois: new Map(),     // id -> POI
    markers: new Map(),  // id -> Leaflet-Marker
    picking: false,
    editingId: null,     // null = neuer POI
    newPosition: null,
    tempMarker: null
  };

  const DEFAULT_CATEGORY = { id: "sonstiges", name: "Sonstiges", color: "#546e7a", icon: "📍" };
  const catName = (cat) => t(`cat.${cat.id}`) === `cat.${cat.id}` ? cat.name : t(`cat.${cat.id}`);

  function categoryOf(poi) {
    return state.categories.get(poi.categoryId) || state.categories.get("sonstiges") || DEFAULT_CATEGORY;
  }

  function categoryIcon(cat) {
    return L.divIcon({
      className: "poi-pin",
      html: `<div class="pin" style="--c:${escapeHtml(cat.color)}"><span>${escapeHtml(cat.icon)}</span></div>`,
      iconSize: [36, 44],
      iconAnchor: [18, 46],
      popupAnchor: [0, -42]
    });
  }

  function categoryBadge(cat) {
    return `<span class="cat-badge" style="--c:${escapeHtml(cat.color)}">${escapeHtml(cat.icon)} ${escapeHtml(catName(cat))}</span>`;
  }

  function popupHtml(poi) {
    const author = poi.author ? `<div class="meta">${icon("user")}<span>${escapeHtml(t("popup.by", { name: poi.author }))}</span></div>` : "";
    const address = poi.address ? `<div class="meta">${icon("pin")}<span>${escapeHtml(poi.address)}</span></div>` : "";
    const desc = poi.description ? `<p>${escapeHtml(poi.description)}</p>` : "";
    const cat = categoryOf(poi);
    return `
      <div class="poi-popup" style="--c:${escapeHtml(cat.color)}">
        <div class="poi-popup-hero">
          <span class="poi-popup-emoji" aria-hidden="true">${escapeHtml(cat.icon)}</span>
          <span class="poi-popup-cat">${escapeHtml(catName(cat))}</span>
        </div>
        <div class="poi-popup-body">
        <h3>${escapeHtml(poi.title)}</h3>
        ${desc}
        ${address}
        ${author}
        <button type="button" class="btn btn-ghost btn-sm btn-story" data-action="tell-story" data-id="${escapeHtml(poi.id)}">${icon("book")} ${t("story.tell")}</button>
        <div class="actions">
          <button type="button" class="btn btn-primary btn-sm btn-route" data-action="route-to" data-kind="poi" data-id="${poi.id}">${icon("nav")} ${t("popup.routeHere")}</button>
          <button type="button" class="icon-btn" data-action="edit-poi" data-id="${poi.id}" title="${t("common.edit")}" aria-label="${t("common.edit")}">${icon("pencil")}</button>
          <button type="button" class="icon-btn danger" data-action="delete-poi" data-id="${poi.id}" title="${t("common.delete")}" aria-label="${t("common.delete")}">${icon("trash")}</button>
        </div>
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
    if (canHover) {
      marker.unbindTooltip();
      marker.bindTooltip(escapeHtml(poi.title), { direction: "top", offset: [0, -44], className: "pin-tip", opacity: 1 });
    }
    if (!marker.tourClickBound) {
      marker.tourClickBound = true;
      // Ausgewählter Marker und Listeneintrag heben sich gegenseitig hervor
      marker.on("popupopen", () => { marker.getElement()?.classList.add("is-active"); marker.closeTooltip(); markDiscoverCard(poi.id, true); });
      marker.on("popupclose", () => { marker.getElement()?.classList.remove("is-active"); markDiscoverCard(poi.id, false); });
      marker.on("mouseover", () => highlightListItem(poi.id, true));
      marker.on("mouseout", () => highlightListItem(poi.id, false));
      marker.on("click", () => {
        // Während eine Tour bearbeitet wird, fügt ein Klick den Ort zur Tour hinzu
        if (tourEditor.active) {
          marker.closePopup();
          addStopToEditor(poi.id);
        }
      });
    }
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
    if (tourView.id) { map.removeLayer(marker); return; }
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
      const [categories, pois] = await Promise.all([api("GET", "/api/categories"), api("GET", `${API}/pois`)]);
      // Manche Kategorien gibt es nur in bestimmten Städten (z. B. Pintxo-Bar in Bilbao)
      categories
        .filter((c) => !c.cities || c.cities.includes(city.id) || pois.some((p) => p.categoryId === c.id))
        .sort((a, b) => (a.id === "sonstiges") - (b.id === "sonstiges"))
        .forEach((c) => state.categories.set(c.id, c));
      fillCategorySelect();
      pois.forEach((p) => renderPoi(p));
      // Marker nacheinander „herunterfallen“ lassen
      [...state.markers.values()].forEach((m, i) => m.getElement()?.style.setProperty("--d", `${Math.min(i * 40, 800)}ms`));
      state.loaded = true;
      applyFilter();
    } catch (err) {
      toast(t("toast.poisFail"), "error");
    }
  }

  // ---------- Stelle auf der Karte wählen ----------
  const btnNew = $("#btn-new-poi");

  function startPicking() {
    map.closePopup();
    $("#empty-hint").hidden = true;
    state.picking = true;
    btnNew.classList.add("active");
    $("#map").classList.add("picking");
    $("#pick-hint").hidden = false;
    updateDiscoverVisibility();
  }

  function stopPicking() {
    state.picking = false;
    btnNew.classList.remove("active");
    $("#map").classList.remove("picking");
    $("#pick-hint").hidden = true;
    updateDiscoverVisibility();
    renderList();
  }

  btnNew.addEventListener("click", () => (state.picking ? stopPicking() : startPicking()));

  // Langes Drücken auf eine freie Kartenstelle öffnet direkt das neue-POI-Formular.
  // Marker, Popups und Karten-Steuerelemente behalten ihr normales Verhalten.
  const mapElement = map.getContainer();
  let longPressTimer = null;
  let longPressStart = null;
  let longPressTriggered = false;
  const LONG_PRESS_MS = 650;
  const LONG_PRESS_MOVE_TOLERANCE = 12;

  mapElement.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || state.picking || state.editingId) return;
    if (event.target.closest(".leaflet-marker-icon, .leaflet-popup, .leaflet-control, button, input, textarea, select, a")) return;
    longPressStart = { x: event.clientX, y: event.clientY };
    longPressTriggered = false;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      if (!longPressStart || state.picking || state.editingId) return;
      longPressTriggered = true;
      state.ignoreNextMapClick = true;
      const latlng = map.mouseEventToLatLng(event);
      openForm(null, latlng);
      toast("Neuer Punkt an dieser Stelle");
    }, LONG_PRESS_MS);
  }, { passive: true });

  mapElement.addEventListener("pointermove", (event) => {
    if (!longPressStart || !longPressTimer) return;
    const distance = Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y);
    if (distance > LONG_PRESS_MOVE_TOLERANCE) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }, { passive: true });

  const finishLongPress = () => {
    clearTimeout(longPressTimer);
    longPressTimer = null;
    longPressStart = null;
    if (longPressTriggered) {
      // Leaflet verarbeitet das zugehörige click-Ereignis direkt nach pointerup.
      setTimeout(() => { state.ignoreNextMapClick = false; }, 0);
    }
  };
  mapElement.addEventListener("pointerup", finishLongPress, { passive: true });
  mapElement.addEventListener("pointercancel", finishLongPress, { passive: true });
  mapElement.addEventListener("contextmenu", (event) => {
    if (longPressTriggered) event.preventDefault();
  });

  map.on("click", (e) => {
    if (state.ignoreNextMapClick) {
      state.ignoreNextMapClick = false;
      return;
    }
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
      const { address } = await api("GET", `${API}/geocode/reverse?lat=${latlng.lat}&lng=${latlng.lng}`);
      return address;
    } catch (err) {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${latlng.lat}&lon=${latlng.lng}`;
      const res = await fetch(url, { headers: { "Accept-Language": `${(window.LANG || {}).code || "de"},de,en` } });
      if (!res.ok) throw new Error("Nominatim nicht erreichbar");
      const data = await res.json();
      return data.display_name || "";
    }
  }

  async function prefillAddress(latlng) {
    const requestId = ++addressRequest;
    addressInput.dataset.userEdited = "";
    addressStatus.textContent = t("form.addrLoading");
    try {
      const address = await reverseGeocode(latlng);
      // Nicht überschreiben, wenn inzwischen selbst etwas eingetragen wurde
      if (requestId === addressRequest && !addressInput.dataset.userEdited) {
        addressInput.value = address || "";
      }
      if (requestId === addressRequest) addressStatus.textContent = address ? "" : t("form.addrNone");
    } catch (err) {
      if (requestId === addressRequest) addressStatus.textContent = t("form.addrFail");
    }
  }

  addressInput.addEventListener("input", () => { addressInput.dataset.userEdited = "1"; });

  function openForm(poi, latlng) {
    form.reset();
    $("#poi-form-error").hidden = true;
    addressStatus.textContent = "";
    state.editingId = poi ? poi.id : null;
    state.newPosition = poi ? null : latlng;

    $("#poi-form-title").textContent = poi ? t("form.edit") : t("form.new");

    if (poi) {
      form.elements.title.value = poi.title;
      form.elements.description.value = poi.description || "";
      form.elements.address.value = poi.address || "";
      form.elements.author.value = poi.author || "";
      form.elements.categoryId.value = categoryOf(poi).id;
    } else {
      form.elements.categoryId.value = localStorage.getItem("stadtapp.lastCategory") || "sonstiges";
      if (!form.elements.categoryId.value) form.elements.categoryId.selectedIndex = 0;
      // Zuletzt verwendeten Namen vorschlagen
      form.elements.author.value = localStorage.getItem("stadtapp.author") || "";
      state.tempMarker = L.marker(latlng, { opacity: 0.6 }).addTo(map);
      prefillAddress(latlng);
    }

    showEl(modal);
    setTimeout(() => form.elements.title.focus(), 50);
  }

  function closeForm() {
    hideEl(modal);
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
      errorEl.textContent = t("form.needTitle");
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
        poi = await api("PUT", `${API}/pois/${editingId}`, payload);
      } else {
        poi = await api("POST", `${API}/pois`, { ...payload, lat: state.newPosition.lat, lng: state.newPosition.lng });
      }
      if (payload.author) localStorage.setItem("stadtapp.author", payload.author);
      localStorage.setItem("stadtapp.lastCategory", payload.categoryId);
      // Ausgeblendete Kategorie wieder einblenden, damit der neue POI sichtbar ist
      if (state.hiddenCategories.delete(payload.categoryId)) saveHiddenCategories();
      closeForm();
      const marker = renderPoi(poi);
      applyFilter();
      marker.openPopup();
      toast(editingId ? t("toast.poiSaved") : t("toast.poiCreated"));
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
      showEl(el);
      const done = (answer) => {
        hideEl(el);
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
    const ok = await confirmDialog(t("confirm.deletePoi", { name: poi.title }));
    if (!ok) return;
    try {
      await api("DELETE", `${API}/pois/${id}`);
      removePoi(id);
      await reloadTours();
      toast(t("toast.poiDeleted"));
    } catch (err) {
      toast(err.message, "error");
    }
  }

  // ---------- Kategorien & Filter ----------
  function fillCategorySelect() {
    const select = $("#poi-category");
    select.innerHTML = [...state.categories.values()]
      .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.icon)} ${escapeHtml(catName(c))}</option>`)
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

  // Schnellfilter-Chips oben auf der Karte (nur Kategorien mit Orten)
  function renderChips() {
    const bar = $("#cat-chips");
    if (!bar) return;
    const counts = {};
    for (const poi of state.pois.values()) counts[categoryOf(poi).id] = (counts[categoryOf(poi).id] || 0) + 1;
    const used = [...state.categories.values()].filter((c) => counts[c.id]);
    const show = used.length >= 2;
    bar.hidden = !show;
    $(".map-wrap").classList.toggle("has-chips", show);
    requestAnimationFrame(syncPopupPadding);
    if (!show) return;
    const filtered = used.some((c) => state.hiddenCategories.has(c.id));
    bar.innerHTML = `
      <button type="button" class="chip chip-all${filtered ? "" : " on"}" data-chip="all" aria-pressed="${!filtered}">${t("chips.all")}<span class="chip-count">${state.pois.size}</span></button>
      ${used.map((c) => {
        const on = filtered && !state.hiddenCategories.has(c.id);
        return `<button type="button" class="chip${on ? " on" : ""}${filtered && !on ? " off" : ""}" data-chip="${escapeHtml(c.id)}" style="--c:${escapeHtml(c.color)}" aria-pressed="${on}">
          <span aria-hidden="true">${escapeHtml(c.icon)}</span>${escapeHtml(catName(c))}<span class="chip-count">${counts[c.id]}</span></button>`;
      }).join("")}`;
  }

  $("#cat-chips")?.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-chip]");
    if (!chip) return;
    const id = chip.dataset.chip;
    const all = [...state.categories.keys()];
    const filtered = all.some((c) => state.hiddenCategories.has(c));
    if (id === "all") {
      // "Alle" schaltet zwischen allen Kategorien und keiner Kategorie um.
      if (filtered) state.hiddenCategories.clear();
      else all.forEach((categoryId) => state.hiddenCategories.add(categoryId));
    }
    else if (!filtered) {
      // Erster Klick: nur diese Kategorie zeigen
      all.forEach((c) => { if (c !== id) state.hiddenCategories.add(c); });
    } else {
      if (state.hiddenCategories.has(id)) state.hiddenCategories.delete(id);
      else state.hiddenCategories.add(id);
    }
    saveHiddenCategories();
    applyFilter();
  });

  function renderFilterList() {
    renderChips();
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
          <span class="cat-name">${escapeHtml(catName(c))}</span>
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
    route: { panel: "#route-panel" },
    tours: { panel: "#tours-panel", button: "#btn-tours" },
    lists: { panel: "#lists-panel", button: "#btn-lists" }
  };
  // Fenster, die sich auch auf dem Desktop gegenseitig ersetzen (gleiche Bildschirmseite)
  const panelGroups = [["list", "tours", "lists"], ["filter", "route"]];

  function setPanel(name, open) {
    const cfg = panels[name];
    const panel = $(cfg.panel);
    const show = open ?? !isShown(panel);
    // Auf dem Smartphone immer nur ein Fenster gleichzeitig
    if (show) {
      const others = isMobile() ? Object.keys(panels) : (panelGroups.find((g) => g.includes(name)) || []);
      for (const other of others) if (other !== name && isShown($(panels[other].panel))) closePanel(other);
    }
    if (show) {
      showEl(panel);
      window.StadtStory?.yield(); // das zuletzt geöffnete Fenster liegt oben
    } else hideEl(panel);
    updateDiscoverVisibility();
    const btn = $(cfg.button);
    if (btn) {
      btn.setAttribute("aria-expanded", String(show));
      btn.classList.toggle("active", show);
    }
  }

  // Schließt ein Fenster inkl. allem, was dazugehört (Route, Tour-Bearbeitung …)
  function closePanel(name) {
    if (name === "route") return hideRoute();
    if (name === "tours") return closeToursPanel();
    setPanel(name, false);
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
    flyToVisible([poi.lat, poi.lng], zoom);
    map.once("moveend", () => marker.openPopup());
  }

  // ---------- Liste ----------
  function sortedPois() {
    return [...state.pois.values()].sort((a, b) => a.title.localeCompare(b.title, LANG_CODE));
  }

  function poiItemHtml(poi, action) {
    const cat = categoryOf(poi);
    const sub = [catName(cat), poi.address].filter(Boolean).join(" · ");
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
    $("#list-count").textContent = (visible.length === 1 ? t("list.count1") : t("list.countN", { n: visible.length })) +
      (all.length !== visible.length ? ` ${t("list.of", { n: all.length })}` : "");
    if (state.loaded) $("#empty-hint").hidden = all.length > 0 || state.picking;
    list.innerHTML = visible.length
      ? visible.map((p) => `<li>${poiItemHtml(p, "focus-poi")}</li>`).join("")
      : `<li class="empty">${all.length ? t("list.emptyFiltered") : t("list.empty")}</li>`;
    renderDiscover(visible);
    const hidden = all.length - visible.length;
    const note = $("#list-hidden-note");
    note.hidden = hidden === 0;
    note.textContent = hidden === 1 ? t("list.hidden1") : t("list.hiddenN", { n: hidden });
  }

  $("#btn-list").addEventListener("click", () => setPanel("list"));

  // Eigene Listen pro Stadt
  let customLists = [];
  let activeCustomListId = "";
  const listSelect = $("#custom-list-select");
  const listItems = $("#custom-list-items");
  async function loadCustomLists(preferredId) {
    try {
      customLists = await api("GET", `${API}/lists`);
      if (preferredId && customLists.some(item => item.id === preferredId)) activeCustomListId = preferredId;
      else if (!customLists.some(item => item.id === activeCustomListId)) activeCustomListId = customLists[0]?.id || "";
      listSelect.innerHTML = customLists.length ? customLists.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("") : '<option value="">Noch keine Liste vorhanden</option>';
      listSelect.value = activeCustomListId; renderCustomListItems();
    } catch (err) { toast("Listen konnten nicht geladen werden.", "error"); }
  }
  function renderCustomListItems() {
    const list = customLists.find(item => item.id === activeCustomListId);
    if (!list) { listItems.innerHTML = '<p class="muted">Erstelle zuerst eine Liste.</p>'; $("#delete-custom-list").disabled = true; return; }
    $("#delete-custom-list").disabled = false;
    listItems.innerHTML = sortedPois().map(poi => `<label class="custom-list-item"><input type="checkbox" data-poi-id="${escapeHtml(poi.id)}" ${list.poiIds.includes(poi.id) ? "checked" : ""}><span>${escapeHtml(categoryOf(poi).icon)} ${escapeHtml(poi.title)}</span></label>`).join("") || '<p class="muted">In dieser Stadt gibt es noch keine Orte.</p>';
  }
  $("#btn-lists").addEventListener("click", async () => { setPanel("lists"); await loadCustomLists(); });
  listSelect.addEventListener("change", () => { activeCustomListId = listSelect.value; renderCustomListItems(); });
  $("#create-list-form").addEventListener("submit", async e => {
    e.preventDefault(); const input = $("#new-list-name"); const name = input.value.trim(); if (!name) return;
    try { const created = await api("POST", `${API}/lists`, { name }); input.value = ""; await loadCustomLists(created.id); toast("Liste erstellt."); }
    catch (err) { toast(err.message, "error"); }
  });
  listItems.addEventListener("change", async e => {
    const checkbox = e.target.closest("input[data-poi-id]"); const list = customLists.find(item => item.id === activeCustomListId); if (!checkbox || !list) return;
    const ids = new Set(list.poiIds); checkbox.checked ? ids.add(checkbox.dataset.poiId) : ids.delete(checkbox.dataset.poiId); checkbox.disabled = true;
    try { Object.assign(list, await api("PUT", `${API}/lists/${list.id}`, { poiIds: [...ids] })); }
    catch (err) { checkbox.checked = !checkbox.checked; toast(err.message, "error"); }
    finally { checkbox.disabled = false; }
  });
  $("#delete-custom-list").addEventListener("click", async () => {
    const list = customLists.find(item => item.id === activeCustomListId); if (!list || !confirm(`Liste "${list.name}" löschen?`)) return;
    try { await api("DELETE", `${API}/lists/${list.id}`); activeCustomListId = ""; await loadCustomLists(); toast("Liste gelöscht."); }
    catch (err) { toast(err.message, "error"); }
  });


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
    let html = `<div class="search-group-title">${icon("sparkle")} ${t("search.mine")}</div>`;
    html += pois.length
      ? pois.map((p, i) => poiItemHtml(p, "search-select").replace('class="poi-list-item"', `class="search-item" data-index="${i}"`)).join("")
      : `<div class="search-empty">${t("search.noPois")}</div>`;
    html += `<div class="search-group-title">${icon("pin")} ${t("search.addresses")}</div>`;
    if (addressState === "loading") html += `<div class="search-empty">${spinner(t("search.loading"))}</div>`;
    else if (addressState === "error") html += `<div class="search-empty">${t("search.error")}</div>`;
    else if (!addresses.length) html += `<div class="search-empty">${escapeHtml(t("search.noAddr", { city: city.name }))}</div>`;
    else {
      html += addresses.map((a, j) => `
        <button type="button" class="search-item" data-action="search-select" data-index="${pois.length + j}">
          <span class="addr-dot" aria-hidden="true">${icon("pin")}</span>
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
      const addresses = await api("GET", `${API}/geocode/search?q=${encodeURIComponent(query)}`);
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
        <span class="cat-badge" style="--c:#4b5563">${icon("pin")} ${t("popup.address")}</span>
        <h3>${escapeHtml(a.name)}</h3>
        <div class="meta">${icon("pin")}<span>${escapeHtml(a.address)}</span></div>
        <div class="actions">
          <button type="button" class="btn btn-primary btn-sm btn-route" data-action="route-to" data-kind="search">${icon("nav")} ${t("popup.routeHere")}</button>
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
        icon: L.divIcon({ className: "search-pin", html: "<div></div>", iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -12] })
      }).addTo(map).bindPopup(addressPopupHtml(a), { maxWidth: 300 });
      search.marker.searchResult = a;
      search.marker.on("popupclose", () => {
        // Suchmarker verschwindet, wenn sein Popup geschlossen wird (außer bei aktiver Route)
        if (!search.marker?.keep) setTimeout(clearSearchMarker, 0);
      });
      flyToVisible([a.lat, a.lng], Math.max(map.getZoom(), 17));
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

  // Kartenausschnitt anpassen, ohne dass offene Fenster etwas verdecken
  function fitToBounds(bounds, maxZoom = 17) {
    const pad = { paddingTopLeft: [40, 40], paddingBottomRight: [40, 40], maxZoom };
    const mapRect = $("#map").getBoundingClientRect();
    // schwebende Leiste oben (Navigation + Chips) und Entdecken-Leiste unten
    const chips = $("#cat-chips");
    const topEdge = isShown(chips) ? chips.getBoundingClientRect().bottom : $(".navbar").getBoundingClientRect().bottom;
    pad.paddingTopLeft[1] = Math.max(pad.paddingTopLeft[1], topEdge - mapRect.top + 24);
    const disc = $("#discover");
    if (isShown(disc)) pad.paddingBottomRight[1] = Math.max(pad.paddingBottomRight[1], mapRect.bottom - disc.getBoundingClientRect().top + 24);
    for (const sel of ["#list-panel", "#tours-panel", "#route-panel", "#filter-panel"]) {
      const el = $(sel);
      if (!isShown(el)) continue;
      const r = el.getBoundingClientRect();
      if (isMobile()) {
        pad.paddingBottomRight[1] = Math.max(pad.paddingBottomRight[1], mapRect.bottom - r.top + 20);
      } else if (r.left - mapRect.left < mapRect.width / 2) {
        pad.paddingTopLeft[0] = Math.max(pad.paddingTopLeft[0], r.right - mapRect.left + 30);
      } else if (sel === "#route-panel") {
        pad.paddingBottomRight[1] = Math.max(pad.paddingBottomRight[1], mapRect.bottom - r.top + 20);
      } else {
        pad.paddingBottomRight[0] = Math.max(pad.paddingBottomRight[0], mapRect.right - r.left + 30);
      }
    }
    map.fitBounds(bounds, pad);
  }

  // Linie „zeichnet“ sich vom Start zum Ziel (nachdem die Karte fertig gezoomt hat)
  function drawLines(lines, waitForMove) {
    if (reduceMotion) return;
    const paths = lines.map((l) => l.getElement && l.getElement()).filter(Boolean);
    paths.forEach((p) => { p.style.opacity = "0"; });
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      for (const p of paths) {
        const len = p.getTotalLength();
        p.style.transition = "none";
        p.style.strokeDasharray = `${len} ${len}`;
        p.style.strokeDashoffset = String(len);
        p.style.opacity = "";
        p.getBoundingClientRect();
        p.style.transition = "stroke-dashoffset 0.9s cubic-bezier(0.45, 0, 0.2, 1)";
        p.style.strokeDashoffset = "0";
        setTimeout(() => { p.style.strokeDasharray = ""; p.style.strokeDashoffset = ""; p.style.transition = ""; }, 950);
      }
    };
    if (waitForMove) { map.once("moveend", start); setTimeout(start, 900); }
    else start();
  }

  function highlightListItem(id, on) {
    const item = document.querySelector(`.poi-list-item[data-id="${CSS.escape(id)}"]`);
    if (!item) return;
    item.classList.toggle("is-hot", on);
    if (on && isShown($("#list-panel"))) item.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }
  function highlightMarker(id, on) {
    state.markers.get(id)?.getElement()?.classList.toggle("is-hot", on);
  }
  ["#poi-list", "#search-results"].forEach((sel) => {
    const list = $(sel);
    if (!list) return;
    list.addEventListener("mouseover", (e) => {
      const item = e.target.closest("[data-id]");
      if (item && state.markers.has(item.dataset.id)) highlightMarker(item.dataset.id, true);
    });
    list.addEventListener("mouseout", (e) => {
      const item = e.target.closest("[data-id]");
      if (item && state.markers.has(item.dataset.id)) highlightMarker(item.dataset.id, false);
    });
  });

  // Sichtbarer Kartenbereich ohne schwebende Leisten und offene Seitenfenster
  function visibleInsets({ ignoreDiscover = false } = {}) {
    const mapRect = $("#map").getBoundingClientRect();
    const chips = $("#cat-chips");
    const topEl = isShown(chips) ? chips : $(".navbar");
    const top = topEl.getBoundingClientRect().bottom - mapRect.top + 8;
    let bottom = 0;
    let left = 0;
    const disc = $("#discover");
    if (isShown(disc) && !ignoreDiscover) bottom = mapRect.bottom - disc.getBoundingClientRect().top + 8;
    for (const sel of ["#list-panel", "#tours-panel"]) {
      const el = $(sel);
      if (!isShown(el)) continue;
      const r = el.getBoundingClientRect();
      if (isMobile()) bottom = Math.max(bottom, mapRect.bottom - r.top + 8);
      else left = Math.max(left, r.right - mapRect.left + 8);
    }
    return { top, bottom, left };
  }

  // Popups halten Abstand zu den Leisten, statt darunter zu verschwinden
  function syncPopupPadding() {
    const ins = visibleInsets();
    L.Popup.prototype.options.autoPanPaddingTopLeft = L.point(Math.max(16, ins.left + 8), ins.top + 8);
    L.Popup.prototype.options.autoPanPaddingBottomRight = L.point(16, ins.bottom + 8);
  }

  // Fliegt so, dass der Ort im unteren Teil des freien Bereichs landet (Platz für das Popup darüber)
  function flyToVisible(latlng, zoom) {
    const size = map.getSize();
    // Auf dem Handy weicht die Entdecken-Leiste dem Popup, also darf der Ort weiter unten landen
    const mobile = isMobile();
    const ins = visibleInsets({ ignoreDiscover: mobile });
    const desired = L.point(ins.left + (size.x - ins.left) / 2, ins.top + (size.y - ins.top - ins.bottom) * (mobile ? 0.86 : 0.72));
    const offset = desired.subtract(size.divideBy(2));
    const target = map.unproject(map.project(latlng, zoom).subtract(offset), zoom);
    syncPopupPadding();
    map.flyTo(target, zoom, { duration: reduceMotion ? 0 : 0.7 });
  }

  // ---------- Entdecken-Leiste (Karten unten auf der Karte) ----------
  const discover = { collapsed: localStorage.getItem("stadtapp.discoverCollapsed") !== "0", lastRandom: null, popupOpen: false };
  map.on("popupopen", () => { discover.popupOpen = true; if (isMobile()) updateDiscoverVisibility(); });
  map.on("popupclose", () => {
    discover.popupOpen = false;
    // kurz warten: beim Wechsel zwischen zwei Popups folgt sofort das nächste popupopen
    if (isMobile()) setTimeout(() => { if (!discover.popupOpen) updateDiscoverVisibility(); }, 60);
  });

  function renderDiscover(visible) {
    const track = $("#discover-track");
    if (!track) return;
    $("#discover-count").textContent = t("discover.count", { n: visible.length });
    track.innerHTML = visible.map((p, i) => {
      const cat = categoryOf(p);
      return `
        <button type="button" class="discover-card" data-action="discover-open" data-id="${escapeHtml(p.id)}" style="--c:${escapeHtml(cat.color)}; --i:${Math.min(i, 8)}">
          <span class="discover-card-top">
            <span class="discover-emoji" aria-hidden="true">${escapeHtml(cat.icon)}</span>
            <span class="discover-cat">${escapeHtml(catName(cat))}</span>
          </span>
          <span class="discover-card-body">
            <span class="discover-name">${escapeHtml(p.title)}</span>
            <span class="discover-desc">${escapeHtml(p.description || p.address || "")}</span>
          </span>
        </button>`;
    }).join("");
    updateDiscoverVisibility();
  }

  function updateDiscoverVisibility() {
    const el = $("#discover");
    const pill = $("#discover-pill");
    if (!el) return;
    const anyPanel = Object.values(panels).some((cfg) => isShown($(cfg.panel)));
    const hasCards = $("#discover-track").children.length > 0;
    const allowed = hasCards && !anyPanel && !state.picking && !(isMobile() && discover.popupOpen);
    const showFull = allowed && !discover.collapsed;
    if (showFull) { if (!isShown(el)) showEl(el); } else hideEl(el);
    pill.hidden = !(allowed && discover.collapsed);
    $(".map-wrap").classList.toggle("has-discover", showFull);
    requestAnimationFrame(syncDiscoverHeight);
  }

  function syncDiscoverHeight() {
    const el = $("#discover");
    const h = isShown(el) ? el.getBoundingClientRect().height : 0;
    $(".map-wrap").style.setProperty("--discover-h", `${Math.round(h)}px`);
    syncPopupPadding();
  }

  function markDiscoverCard(id, on) {
    const card = document.querySelector(`.discover-card[data-id="${CSS.escape(id)}"]`);
    if (!card) return;
    document.querySelectorAll(".discover-card.is-active").forEach((c) => c !== card && c.classList.remove("is-active"));
    card.classList.toggle("is-active", on);
    if (on && isShown($("#discover"))) card.scrollIntoView({ inline: "center", block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
  }

  $("#discover-track")?.addEventListener("click", (e) => {
    const card = e.target.closest(".discover-card");
    if (card) focusPoi(card.dataset.id);
  });
  $("#discover-track")?.addEventListener("mouseover", (e) => {
    const card = e.target.closest(".discover-card");
    if (card) highlightMarker(card.dataset.id, true);
  });
  $("#discover-track")?.addEventListener("mouseout", (e) => {
    const card = e.target.closest(".discover-card");
    if (card) highlightMarker(card.dataset.id, false);
  });
  document.querySelectorAll(".discover-arrow").forEach((b) => b.addEventListener("click", () => {
    const track = $("#discover-track");
    track.scrollBy({ left: Number(b.dataset.dir) * track.clientWidth * 0.8, behavior: reduceMotion ? "auto" : "smooth" });
  }));
  function setDiscoverCollapsed(collapsed) {
    discover.collapsed = collapsed;
    localStorage.setItem("stadtapp.discoverCollapsed", collapsed ? "1" : "0");
    updateDiscoverVisibility();
  }
  $("#discover-toggle")?.addEventListener("click", () => setDiscoverCollapsed(true));
  $("#discover-pill")?.addEventListener("click", () => setDiscoverCollapsed(false));

  // „Überrasch mich“: zufälliger sichtbarer Ort
  $("#btn-random")?.addEventListener("click", () => {
    const pool = sortedPois().filter(isPoiVisible).filter((p) => p.id !== discover.lastRandom);
    if (!pool.length) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    discover.lastRandom = pick.id;
    const dice = $("#btn-random .dice");
    dice.classList.remove("roll");
    void dice.offsetWidth;
    dice.classList.add("roll");
    focusPoi(pick.id);
  });

  // Höhe der schwebenden Leiste oben für die Positionen der Fenster
  const navbarEl = $(".navbar");
  const syncNavSpace = () => document.documentElement.style.setProperty("--nav-space", `${Math.round(navbarEl.getBoundingClientRect().bottom + 12)}px`);
  if ("ResizeObserver" in window) new ResizeObserver(() => { syncNavSpace(); syncDiscoverHeight(); }).observe(navbarEl);
  syncNavSpace();
  window.addEventListener("resize", () => { syncNavSpace(); syncDiscoverHeight(); });

  // ---------- Formatierung ----------
  function formatDistance(m) {
    return m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} km`;
  }

  function formatDuration(s) {
    const min = Math.max(1, Math.round(s / 60));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    return rest ? `${h} h ${rest} min` : `${h} h`;
  }

  const MODE_LABELS = { foot: t("mode.foot"), bike: t("mode.bike"), car: t("mode.car") };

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
        reject(new Error(t("geo.unsupported")));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve(L.latLng(pos.coords.latitude, pos.coords.longitude)),
        (err) => {
          const messages = {
            1: t("geo.denied"),
            2: t("geo.unavailable"),
            3: t("geo.timeout")
          };
          reject(new Error(messages[err.code] || t("geo.fail")));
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
    if (route.casing) map.removeLayer(route.casing);
    if (route.meMarker) map.removeLayer(route.meMarker);
    route.line = null;
    route.casing = null;
    route.meMarker = null;
  }

  async function calculateRoute({ fit = true } = {}) {
    const requestId = ++route.request;
    updateModeButtons($("#route-panel"), route.mode);
    setRouteInfo(spinner(route.origin ? t("route.calculating") : t("route.locating")));
    try {
      if (!route.origin) route.origin = await getPosition();
      if (requestId !== route.request) return;
      setRouteInfo(spinner(t("route.calculating")));
      const result = await fetchRoute(route.mode, [route.origin, route.dest]);
      if (requestId !== route.request) return;

      clearRouteLayers();
      route.casing = L.polyline(result.path, { color: "#fff", weight: 10, opacity: 0.95, interactive: false }).addTo(map);
      route.line = L.polyline(result.path, { color: "#1a73e8", weight: 6, opacity: 0.95, interactive: false }).addTo(map);
      drawLines([route.casing, route.line], fit);
      route.meMarker = L.marker(route.origin, {
        icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: t("geo.you"),
        zIndexOffset: 1000
      }).addTo(map).bindTooltip(t("geo.you"));
      if (fit) fitToBounds(route.line.getBounds());

      const far = map.distance(route.origin, L.latLng(city.center)) > 50000;
      setRouteInfo(`
        <div class="route-stats">
          <div><strong>${formatDistance(result.distance)}</strong><span>${t("route.distance")}</span></div>
          <div><strong>${formatDuration(result.duration)}</strong><span>${t("route.duration", { mode: MODE_LABELS[route.mode] })}</span></div>
        </div>
        ${far ? `<p class="note">${escapeHtml(t("route.far", { city: city.name }))}</p>` : ""}`);
    } catch (err) {
      if (requestId !== route.request) return;
      setRouteInfo(`<p class="error">${escapeHtml(err.message)}</p>`);
    }
  }

  function startRoute(dest) {
    map.closePopup();
    hideTour();
    if (tourEditor.active) cancelTourEditor();
    if (isShown($("#tours-panel")) && !isMobile()) renderTourList();
    route.dest = dest;
    route.origin = null; // Standort bei jeder neuen Route neu bestimmen
    clearRouteLayers();
    $("#route-title").textContent = t("route.title", { name: dest.name });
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

  // ---------- Touren ----------
  const MODE_ICONS = { foot: "🚶", bike: "🚲", car: "🚗" };
  const tours = new Map(); // id -> Tour
  const tourView = { id: null, layer: null, request: 0, result: null };
  const tourEditor = { active: false, id: null, name: "", description: "", mode: "foot", poiIds: [], layer: null };

  async function reloadTours() {
    try {
      const list = await api("GET", `${API}/tours`);
      tours.clear();
      list.forEach((tr) => tours.set(tr.id, tr));
      if (tourView.id && !tours.has(tourView.id)) hideTour();
      if (isShown($("#tours-panel")) && !tourEditor.active) {
        tourView.id ? showTour(tourView.id, { fit: false }) : renderTourList();
      }
    } catch (err) {
      toast(t("toast.toursFail"), "error");
    }
  }

  function tourStops(tour) {
    return tour.poiIds.map((id) => state.pois.get(id)).filter(Boolean);
  }

  function numberIcon(n, editing) {
    return L.divIcon({
      className: "tour-num-pin" + (editing ? " editing" : ""),
      html: `<div>${n}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14]
    });
  }

  function openToursPanel() {
    setPanel("tours", true);
    if (!tourEditor.active && !tourView.id) renderTourList();
  }

  function closeToursPanel() {
    if (tourEditor.active) cancelTourEditor();
    hideTour();
    setPanel("tours", false);
  }

  $("#btn-tours").addEventListener("click", () => {
    if (!isShown($("#tours-panel"))) openToursPanel();
    else closeToursPanel();
  });

  // --- Übersicht aller Touren ---
  function renderTourList() {
    $("#tours-title").textContent = t("tours.title");
    $("#tours-sub").textContent = t("tours.sub", { city: city.name });
    const list = [...tours.values()].sort((a, b) => a.name.localeCompare(b.name, LANG_CODE));
    $("#tours-body").innerHTML = `
      <div class="tours-toolbar">
        <button type="button" class="btn btn-primary" data-action="tour-new">${icon("plus")} ${t("tour.new")}</button>
      </div>
      <ul class="tour-list">
        ${list.length ? list.map((tr) => `
          <li class="tour-item">
            <button type="button" class="tour-open" data-action="tour-show" data-id="${escapeHtml(tr.id)}">
              <span class="tour-icon" aria-hidden="true">${MODE_ICONS[tr.mode] || "🚶"}</span>
              <span class="item-text">
                <span class="item-title">${escapeHtml(tr.name)}</span>
                <span class="item-sub">${stopsLabel(tourStops(tr).length)} · ${MODE_LABELS[tr.mode] || ""}</span>
              </span>
            </button>
            <button type="button" class="stop-btn" data-action="tour-edit" data-id="${escapeHtml(tr.id)}" title="${t("tour.edit")}" aria-label="${t("tour.edit")}">${icon("pencil")}</button>
            <button type="button" class="stop-btn danger" data-action="tour-delete" data-id="${escapeHtml(tr.id)}" title="${t("tour.delete")}" aria-label="${t("tour.delete")}">${icon("trash")}</button>
          </li>`).join("") : `<li class="empty">${t("tour.empty")}</li>`}
      </ul>`;
  }

  // --- Tour auf der Karte anzeigen ---
  function hideTour() {
    tourView.request++;
    if (tourView.layer) map.removeLayer(tourView.layer);
    tourView.layer = null;
    tourView.id = null;
    tourView.result = null;
    for (const id of state.markers.keys()) updateMarkerVisibility(id);
  }

  function renderTourDetail(tour, info) {
    const stops = tourStops(tour);
    const legs = tourView.result?.legs || [];
    $("#tours-title").textContent = tour.name;
    $("#tours-sub").textContent = t("tour.sub", { n: stops.length });
    let stats = "";
    if (stops.length < 2) {
      stats = `<p class="tour-warning">${escapeHtml(t("tour.tooFew", { n: stops.length }))}</p>`;
    } else if (info === "loading") {
      stats = spinner(t("route.calculating"));
    } else if (info === "error") {
      stats = `<p class="tour-warning">${t("route.fail")}</p>`;
    } else if (tourView.result) {
      stats = `
        <div class="route-stats">
          <div><strong>${formatDistance(tourView.result.distance)}</strong><span>${t("tour.total")}</span></div>
          <div><strong>${formatDuration(tourView.result.duration)}</strong><span>${t("route.duration", { mode: MODE_LABELS[tour.mode] })}</span></div>
        </div>`;
    }
    $("#tours-body").innerHTML = `
      <div class="tour-section">
        <span class="tour-mode-chip">${MODE_ICONS[tour.mode]} ${t("tour.recommended", { mode: MODE_LABELS[tour.mode] })}</span>
        ${tour.description ? `<p class="tour-desc">${escapeHtml(tour.description)}</p>` : ""}
        ${stats}
      </div>
      <div class="tour-section">
        <h3>${t("tour.stations")}</h3>
        <ol class="stop-list">
          ${stops.map((p, i) => `
            <li>
              <span class="stop-num">${i + 1}</span>
              <span class="stop-name"><button type="button" data-action="tour-stop-focus" data-id="${escapeHtml(p.id)}">${escapeHtml(p.title)}</button></span>
            </li>
            ${legs[i] && i < stops.length - 1 ? `<li class="stop-leg">${formatDistance(legs[i].distance)} · ${formatDuration(legs[i].duration)}</li>` : ""}`).join("")}
        </ol>
      </div>
      <div class="tour-footer">
        <button type="button" class="btn btn-ghost btn-sm" data-action="tour-back" style="margin-right:auto">${icon("chevron-left")} ${t("tour.back")}</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="tour-edit" data-id="${escapeHtml(tour.id)}">${icon("pencil")} ${t("common.edit")}</button>
        <button type="button" class="btn btn-danger btn-sm" data-action="tour-delete" data-id="${escapeHtml(tour.id)}" aria-label="${t("tour.delete")}">${icon("trash")}</button>
      </div>`;
  }

  async function showTour(id, { fit = true } = {}) {
    const tour = tours.get(id);
    if (!tour) return;
    hideRoute();
    hideTour();
    tourView.id = id;
    const requestId = ++tourView.request;
    setPanel("tours", true);
    // Bei einer ausgewählten Tour nur deren nummerierte Stationen zeigen.
    for (const marker of state.markers.values()) map.removeLayer(marker);

    const stops = tourStops(tour);
    tourView.layer = L.layerGroup().addTo(map);
    // Dezente Verbindung zwischen den Stationen bleibt auch sichtbar,
    // während die genaue Straßenroute geladen wird oder falls sie fehlschlägt.
    if (stops.length > 1) {
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c8102e";
      L.polyline(stops.map((poi) => [poi.lat, poi.lng]), {
        color: accent, weight: 4, opacity: 0.72, dashArray: "7 8",
        lineCap: "round", lineJoin: "round", interactive: false
      }).addTo(tourView.layer);
    }
    stops.forEach((poi, i) => {
      L.marker([poi.lat, poi.lng], { icon: numberIcon(i + 1), zIndexOffset: 800, title: poi.title })
        .bindPopup(popupHtml(poi), { maxWidth: 300 })
        .addTo(tourView.layer);
    });
    if (stops.length && fit) {
      fitToBounds(L.latLngBounds(stops.map((p) => [p.lat, p.lng])), isMobile() ? 18 : 16);
    }
    if (stops.length < 2) return renderTourDetail(tour);

    renderTourDetail(tour, "loading");
    try {
      const result = await fetchRoute(tour.mode, stops.map((p) => L.latLng(p.lat, p.lng)));
      if (requestId !== tourView.request) return;
      tourView.result = result;
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#c8102e";
      const casing = L.polyline(result.path, { color: "#fff", weight: 9, opacity: 0.95, interactive: false }).addTo(tourView.layer);
      const line = L.polyline(result.path, { color: accent, weight: 5, opacity: 0.9, interactive: false }).addTo(tourView.layer);
      drawLines([casing, line], fit);
      renderTourDetail(tour);
      if (fit) fitToBounds(line.getBounds(), isMobile() ? 18 : 16);
    } catch (err) {
      if (requestId !== tourView.request) return;
      renderTourDetail(tour, "error");
    }
  }

  async function deleteTour(id) {
    const tour = tours.get(id);
    if (!tour) return;
    const ok = await confirmDialog(t("confirm.deleteTour", { name: tour.name }));
    if (!ok) return;
    try {
      await api("DELETE", `${API}/tours/${id}`);
      tours.delete(id);
      if (tourView.id === id) hideTour();
      renderTourList();
      toast(t("toast.tourDeleted"));
    } catch (err) {
      toast(err.message, "error");
    }
  }

  // --- Tour anlegen / bearbeiten ---
  function startTourEditor(id) {
    const tour = id ? tours.get(id) : null;
    hideRoute();
    hideTour();
    stopPicking();
    map.closePopup();
    Object.assign(tourEditor, {
      active: true,
      id: tour ? tour.id : null,
      name: tour ? tour.name : "",
      description: tour ? tour.description || "" : "",
      mode: tour ? tour.mode : "foot",
      poiIds: tour ? tour.poiIds.filter((pid) => state.pois.has(pid)) : [],
      layer: L.layerGroup().addTo(map)
    });
    $("#map").classList.add("tour-editing");
    setPanel("tours", true);
    renderTourEditor();
    if (isMobile()) toast(t("toast.tapToAdd"));
  }

  function endTourEditor() {
    if (tourEditor.layer) map.removeLayer(tourEditor.layer);
    Object.assign(tourEditor, { active: false, id: null, layer: null, poiIds: [] });
    $("#map").classList.remove("tour-editing");
  }

  function cancelTourEditor() {
    endTourEditor();
    renderTourList();
  }

  function renderEditorMarkers() {
    tourEditor.layer.clearLayers();
    tourEditor.poiIds.forEach((id, i) => {
      const poi = state.pois.get(id);
      if (!poi) return;
      L.marker([poi.lat, poi.lng], { icon: numberIcon(i + 1, true), zIndexOffset: 900, interactive: false, title: poi.title })
        .addTo(tourEditor.layer);
    });
  }

  function renderTourEditor(error) {
    const ids = tourEditor.poiIds;
    $("#tours-title").textContent = tourEditor.id ? t("tour.edit") : t("tour.new");
    $("#tours-sub").textContent = t("tour.selected", { n: tourEditor.poiIds.length });
    $("#tours-body").innerHTML = `
      <form id="tour-form" class="tour-section tour-editor" novalidate>
        <label class="field">
          <span>${t("tour.name")} *</span>
          <input name="name" type="text" maxlength="120" required autocomplete="off" placeholder="${t("tour.namePh")}" value="${escapeHtml(tourEditor.name)}">
        </label>
        <label class="field">
          <span>${t("tour.description")}</span>
          <textarea name="description" rows="2" maxlength="1000" placeholder="${t("tour.descriptionPh")}">${escapeHtml(tourEditor.description)}</textarea>
        </label>
        <div class="field">
          <span>${t("tour.mode")}</span>
          <div class="mode-switch" role="group" aria-label="${t("tour.mode")}">
            ${["foot", "bike", "car"].map((m) => `<button type="button" class="mode-btn ${tourEditor.mode === m ? "active" : ""}" data-action="tour-editor-mode" data-mode="${m}">${MODE_ICONS[m]} ${MODE_LABELS[m]}</button>`).join("")}
          </div>
        </div>
      </form>
      <div class="tour-section">
        <h3>${t("tour.places", { n: ids.length })}</h3>
        <p class="tour-hint">${icon("pin")}<span>${t("tour.hint")}</span></p>
        <ol class="stop-list" style="margin-top:10px">
          ${ids.map((id, i) => {
            const poi = state.pois.get(id);
            return `
              <li>
                <span class="stop-num">${i + 1}</span>
                <span class="stop-name">${escapeHtml(poi ? poi.title : "?")}</span>
                <button type="button" class="stop-btn" data-action="tour-stop-up" data-index="${i}" ${i === 0 ? "disabled" : ""} aria-label="${t("tour.up")}">${icon("chevron-up")}</button>
                <button type="button" class="stop-btn" data-action="tour-stop-down" data-index="${i}" ${i === ids.length - 1 ? "disabled" : ""} aria-label="${t("tour.down")}">${icon("chevron-down")}</button>
                <button type="button" class="stop-btn danger" data-action="tour-stop-remove" data-index="${i}" aria-label="${t("tour.remove")}">${icon("x")}</button>
              </li>`;
          }).join("")}
        </ol>
        ${ids.length < 2 ? `<p class="muted" style="margin:8px 0 0;font-size:.88rem">${t("tour.minTwo")}</p>` : ""}
        ${error ? `<p class="form-error">${escapeHtml(error)}</p>` : ""}
      </div>
      <div class="tour-footer">
        <button type="button" class="btn btn-ghost" data-action="tour-editor-cancel">${t("common.cancel")}</button>
        <button type="button" class="btn btn-primary" data-action="tour-editor-save" ${ids.length < 2 ? "disabled" : ""}>${t("common.save")}</button>
      </div>`;
    const form = $("#tour-form");
    form.elements.name.addEventListener("input", (e) => { tourEditor.name = e.target.value; });
    form.elements.description.addEventListener("input", (e) => { tourEditor.description = e.target.value; });
    form.addEventListener("submit", (e) => e.preventDefault());
    renderEditorMarkers();
  }

  function addStopToEditor(poiId) {
    const ids = tourEditor.poiIds;
    if (ids[ids.length - 1] === poiId) {
      toast(t("toast.alreadyLast"));
      return;
    }
    if (ids.length >= 25) {
      toast(t("toast.max25"), "error");
      return;
    }
    ids.push(poiId);
    renderTourEditor();
    const list = document.querySelector("#tours-body .stop-list");
    list?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }

  function moveStop(index, delta) {
    const ids = tourEditor.poiIds;
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    renderTourEditor();
  }

  async function saveTourEditor() {
    const payload = {
      name: tourEditor.name.trim(),
      description: tourEditor.description.trim(),
      mode: tourEditor.mode,
      poiIds: tourEditor.poiIds
    };
    if (!payload.name) return renderTourEditor(t("tour.needName"));
    if (payload.poiIds.length < 2) return renderTourEditor(t("tour.needTwo"));
    try {
      const saved = tourEditor.id
        ? await api("PUT", `${API}/tours/${tourEditor.id}`, payload)
        : await api("POST", `${API}/tours`, payload);
      const isNew = !tourEditor.id;
      tours.set(saved.id, saved);
      endTourEditor();
      toast(isNew ? t("toast.tourCreated") : t("toast.tourSaved"));
      showTour(saved.id);
    } catch (err) {
      renderTourEditor(err.message);
    }
  }

  // ---------- Stadt wechseln ----------
  const btnCity = $("#btn-city");
  function toggleCityMenu(open) {
    const menu = $("#city-menu");
    const show = open ?? menu.hidden;
    menu.hidden = !show;
    btnCity.setAttribute("aria-expanded", String(show));
  }
  btnCity.addEventListener("click", (e) => { e.stopPropagation(); toggleCityMenu(); });
  document.addEventListener("click", (e) => { if (!e.target.closest(".brand-wrap")) toggleCityMenu(false); });

  // ---------- Willkommen / Hilfe ----------
  function showWelcome(show = true) {
    if (show) showEl($("#welcome-modal"));
    else hideEl($("#welcome-modal"));
    if (!show) localStorage.setItem(storeKey("welcomed"), "1");
  }
  $("#btn-help").addEventListener("click", () => showWelcome(true));
  if (!localStorage.getItem(storeKey("welcomed"))) showWelcome(true);

  // ---------- Eigener Standort ----------
  let locateMarker = null;
  $("#btn-locate").addEventListener("click", async () => {
    const btn = $("#btn-locate");
    btn.classList.add("loading");
    try {
      const pos = await getPosition();
      if (locateMarker) map.removeLayer(locateMarker);
      locateMarker = L.marker(pos, {
        icon: L.divIcon({ className: "", html: '<div class="me-dot"></div>', iconSize: [24, 24], iconAnchor: [12, 12] }),
        zIndexOffset: 1000
      }).addTo(map).bindTooltip(t("geo.here"));
      map.flyTo(pos, Math.max(map.getZoom(), 16), { duration: 0.8 });
      if (map.distance(pos, L.latLng(city.center)) > 50000) toast(t("toast.notInCity", { city: city.name }));
    } catch (err) {
      toast(err.message, "error");
    } finally {
      btn.classList.remove("loading");
    }
  });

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
    } else if (action === "close-welcome") {
      showWelcome(false);
    } else if (action === "close-route") {
      hideRoute();
    } else if (action === "close-tours") {
      closeToursPanel();
    } else if (action === "tour-new") {
      startTourEditor(null);
    } else if (action === "tour-show") {
      showTour(id);
    } else if (action === "tour-back") {
      hideTour();
      renderTourList();
    } else if (action === "tour-edit") {
      startTourEditor(id);
    } else if (action === "tour-delete") {
      deleteTour(id);
    } else if (action === "tour-stop-focus") {
      const poi = state.pois.get(id);
      if (poi) {
        flyToVisible([poi.lat, poi.lng], Math.max(map.getZoom(), 17));
        if (isMobile()) setPanel("tours", false);
      }
    } else if (action === "tour-editor-mode") {
      tourEditor.mode = target.dataset.mode;
      renderTourEditor();
    } else if (action === "tour-stop-up") {
      moveStop(Number(target.dataset.index), -1);
    } else if (action === "tour-stop-down") {
      moveStop(Number(target.dataset.index), 1);
    } else if (action === "tour-stop-remove") {
      tourEditor.poiIds.splice(Number(target.dataset.index), 1);
      renderTourEditor();
    } else if (action === "tour-editor-cancel") {
      cancelTourEditor();
    } else if (action === "tour-editor-save") {
      saveTourEditor();
    } else if (action === "close-list") {
      setPanel("list", false);
    } else if (action === "close-lists") {
      setPanel("lists", false);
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
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
    if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      searchInput.focus();
      searchInput.select();
      return;
    }
    if (e.key !== "Escape") return;
    if (isShown(layerMenu)) { hideEl(layerMenu); return; }
    if (isShown($("#welcome-modal"))) showWelcome(false);
    else if (isShown(modal)) closeForm();
    else if (state.picking) stopPicking();
    else if (window.StadtStory?.isOpen() && !isShown($("#confirm-modal"))) window.StadtStory.close();
    else if (isShown($("#filter-panel"))) setPanel("filter", false);
    else if (isShown($("#list-panel"))) setPanel("list", false);
    else if (isShown($("#tours-panel")) && !tourEditor.active) closeToursPanel();
  });

  // Auf dem Handy: Fenster am Kopf nach unten wischen zum Schließen
  for (const [name, cfg] of Object.entries(panels)) {
    const panel = $(cfg.panel);
    const header = panel?.querySelector(".panel-header");
    if (!header) continue;
    let startY = null;
    let dy = 0;
    header.addEventListener("pointerdown", (e) => {
      if (!isMobile() || e.target.closest("button, a, input, select")) return;
      startY = e.clientY;
      dy = 0;
      panel.style.transition = "none";
      header.setPointerCapture(e.pointerId);
    });
    header.addEventListener("pointermove", (e) => {
      if (startY === null) return;
      dy = Math.max(0, e.clientY - startY);
      panel.style.transform = `translateY(${dy}px)`;
    });
    const end = () => {
      if (startY === null) return;
      startY = null;
      if (dy > 80) {
        panel.style.setProperty("--drag", `${dy}px`);
        panel.style.transform = "";
        panel.style.transition = "";
        closePanel(name);
        setTimeout(() => panel.style.removeProperty("--drag"), 250);
      } else {
        panel.style.transition = "transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)";
        panel.style.transform = "";
        setTimeout(() => { panel.style.transition = ""; }, 220);
      }
    };
    header.addEventListener("pointerup", end);
    header.addEventListener("pointercancel", end);
  }

  loadPois().then(reloadTours);

  window.stadtMap = map;
  // Schnittstelle für story.js (KI-Reiseführer)
  window.StadtApp = {
    api: API,
    t,
    icon,
    getPoi: (id) => state.pois.get(id),
    isMobile,
    closePopup: () => map.closePopup()
  };
})();
