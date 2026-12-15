// Konfiguration aller Städte der StadtApp.
// Jede Stadt hat ihre eigene Karte und eigene POIs und Touren.
const CITIES = {
  bilbao: {
    id: "bilbao",
    name: "Bilbao",
    country: "Spanien",
    center: [43.263, -2.935],
    zoom: 14,
    // Begrenzungsrahmen für die Adresssuche: [West, Süd, Ost, Nord]
    bbox: [-3.02, 43.21, -2.86, 43.30],
    accent: "#c8102e",
    accentDark: "#9b0c23",
    icon: "🏙️",
    tagline: "Guggenheim, Casco Viejo und die besten Pintxos – entdecke Bilbao neu.",
    highlights: ["Guggenheim", "Casco Viejo", "Ría"]
  },
  karlsruhe: {
    id: "karlsruhe",
    name: "Karlsruhe",
    country: "Deutschland",
    center: [49.0094, 8.4044],
    zoom: 14,
    bbox: [8.28, 48.94, 8.54, 49.09],
    accent: "#0f7b5f",
    accentDark: "#0a5c47",
    icon: "🏰",
    tagline: "Die Fächerstadt rund um Schloss, Schlossgarten und KIT.",
    highlights: ["Schloss", "Fächerstadt", "KIT"]
  },
  heidelberg: {
    id: "heidelberg",
    name: "Heidelberg",
    country: "Deutschland",
    center: [49.4105, 8.7000],
    zoom: 14,
    bbox: [8.57, 49.35, 8.80, 49.46],
    accent: "#a4462b",
    accentDark: "#7d3420",
    icon: "🏯",
    tagline: "Schloss, Alte Brücke und Philosophenweg – Romantik am Neckar.",
    highlights: ["Schloss", "Alte Brücke", "Altstadt"]
  }
};

module.exports = { CITIES, CITY_LIST: Object.values(CITIES) };
