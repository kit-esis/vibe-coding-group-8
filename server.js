const express = require("express");
const path = require("path");
const store = require("./lib/store");
const poisRouter = require("./lib/pois");
const geocode = require("./lib/geocode");
const categoriesRouter = require("./lib/categories");
const routing = require("./lib/routing");
const toursRouter = require("./lib/tours");

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.json({ limit: "100kb" }));

// Stadt-Konfiguration
const CITY = {
  name: "Bilbao",
  center: [43.263, -2.935],
  zoom: 14,
  // Begrenzungsrahmen für die Adresssuche: [West, Süd, Ost, Nord]
  bbox: [-3.02, 43.21, -2.86, 43.30]
};

// Karlsruhe erhält eine eigene Ansicht; Bilbaos Konfiguration und APIs bleiben bestehen.
const KARLSRUHE = {
  name: "Karlsruhe",
  center: [49.009, 8.407],
  zoom: 14,
  bbox: [8.28, 48.91, 8.56, 49.08]
};

// Daten beim Start laden (legt data/db.json an, falls nicht vorhanden)
store.data();

// Statische Dateien (eigenes CSS/JS und Leaflet aus node_modules)
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));

// API
app.use("/api/categories", categoriesRouter);
app.use("/api/pois", poisRouter);
app.use("/api/tours", toursRouter);
app.use("/api/geocode", geocode.createRouter(CITY));
app.use("/api/route", routing.router);

// Startseite: Auswahl der Stadt
const CITY_CHOICES = [
  { name: "Bilbao", path: "/bilbao", icon: "🏙️", color: "#b30d2b", text: "Guggenheim, Casco Viejo, Pintxos – Bilbao neu entdecken." },
  { name: "Karlsruhe", path: "/karlsruhe", icon: "🏰", color: "#1f6b50", text: "Die Fächerstadt rund um Schloss und KIT." }
];

app.get("/", (req, res) => {
  res.render("home", { cities: CITY_CHOICES });
});

app.get("/bilbao", (req, res) => {
  res.render("index", { city: CITY });
});

app.get("/karlsruhe", (req, res) => {
  res.render("karlsruhe", { city: KARLSRUHE });
});

app.listen(3000, "0.0.0.0", () => {
  console.log(`StadtApp ${CITY.name} läuft auf Port 3000`);
});
