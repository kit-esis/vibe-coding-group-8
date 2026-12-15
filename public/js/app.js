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
    pois: new Map(),     // id -> POI
    markers: new Map(),  // id -> Leaflet-Marker
    picking: false,
    editingId: null,     // null = neuer POI
    newPosition: null,
    tempMarker: null
  };

  function popupHtml(poi) {
    const author = poi.author ? `<div class="meta">von ${escapeHtml(poi.author)}</div>` : "";
    const address = poi.address ? `<div class="meta">📍 ${escapeHtml(poi.address)}</div>` : "";
    const desc = poi.description ? `<p>${escapeHtml(poi.description)}</p>` : "";
    return `
      <div class="poi-popup">
        <h3>${escapeHtml(poi.title)}</h3>
        ${desc}
        ${address}
        ${author}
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
      marker = L.marker([poi.lat, poi.lng], { title: poi.title }).addTo(map);
      state.markers.set(poi.id, marker);
    } else {
      marker.setLatLng([poi.lat, poi.lng]);
    }
    marker.bindPopup(popupHtml(poi), { maxWidth: 300 });
    return marker;
  }

  function removePoi(id) {
    const marker = state.markers.get(id);
    if (marker) map.removeLayer(marker);
    state.markers.delete(id);
    state.pois.delete(id);
  }

  async function loadPois() {
    try {
      const pois = await api("GET", "/api/pois");
      pois.forEach(renderPoi);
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
    } else {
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
      author: form.elements.author.value.trim()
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
      closeForm();
      renderPoi(poi).openPopup();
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
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!modal.hidden) closeForm();
    else if (state.picking) stopPicking();
  });

  loadPois();

  window.stadtMap = map;
})();
