(function () {
  const city = window.CITY;

  const map = L.map("map", {
    center: city.center,
    zoom: city.zoom,
    zoomControl: true
  });

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende'
  }).addTo(map);

  // Karte nach Größenänderung (z. B. Drehen des Smartphones) neu berechnen
  window.addEventListener("resize", () => map.invalidateSize());

  window.stadtMap = map;
})();
