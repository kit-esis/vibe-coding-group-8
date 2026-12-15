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
    accent2: "#ff6b35",
    icon: "🏙️",
    photo: {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/4/43/Museo_Guggenheim_--_2021_--_Bilbao%2C_Euskadi%2C_Espa%C3%B1a.jpg/1280px-Museo_Guggenheim_--_2021_--_Bilbao%2C_Euskadi%2C_Espa%C3%B1a.jpg",
      author: "José Ligero Loarte",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Museo_Guggenheim_--_2021_--_Bilbao,_Euskadi,_Espa%C3%B1a.jpg"
    },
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
    accent2: "#1fc79a",
    icon: "🏛️",
    photo: {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Aerial_image_of_the_Karlsruhe_Schlossgarten_%28view_from_the_south%29.jpg/1280px-Aerial_image_of_the_Karlsruhe_Schlossgarten_%28view_from_the_south%29.jpg",
      author: "Carsten Steger",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Aerial_image_of_the_Karlsruhe_Schlossgarten_(view_from_the_south).jpg"
    },
    tagline: "Die Fächerstadt rund um Schloss, Schlossgarten und KIT.",
    highlights: ["Schloss", "Fächerstadt", "KIT"]
  },
  heidelberg: {
    id: "heidelberg",
    name: "Heidelberg",
    country: "Deutschland",
    center: [49.4105, 8.7000],
    zoom: 14,
    bbox: [8.60, 49.35, 8.80, 49.46],
    accent: "#a4462b",
    accentDark: "#7d3420",
    accent2: "#f0913a",
    icon: "🏰",
    photo: {
      url: "https://upload.wikimedia.org/wikipedia/commons/thumb/3/38/Heidelberg-Altstadt.jpg/1280px-Heidelberg-Altstadt.jpg",
      author: "Jörg Braukmann",
      license: "CC BY-SA 4.0",
      source: "https://commons.wikimedia.org/wiki/File:Heidelberg-Altstadt.jpg"
    },
    tagline: "Schloss, Alte Brücke und Philosophenweg – Romantik am Neckar.",
    highlights: ["Schloss", "Alte Brücke", "Altstadt"]
  }
};

module.exports = { CITIES, CITY_LIST: Object.values(CITIES) };
