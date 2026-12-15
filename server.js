const express = require("express");
const path = require("path");
const store = require("./lib/store");
const poisRouter = require("./lib/pois");
const geocode = require("./lib/geocode");
const categoriesRouter = require("./lib/categories");

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.json({ limit: "100kb" }));

// Stadt-Konfiguration
const CITY = {
  name: "Bilbao",
  center: [43.263, -2.935],
  zoom: 14
};

// Karlsruhe als zusätzliche Stadtansicht; Bilbaos Startseite bleibt bestehen.
const KARLSRUHE = {
  name: "Karlsruhe",
  center: [49.009, 8.407],
  zoom: 14
};

// Daten beim Start laden (legt data/db.json an, falls nicht vorhanden)
store.data();

// Statische Dateien (eigenes CSS/JS und Leaflet aus node_modules)
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));

// API
app.use("/api/categories", categoriesRouter);
app.use("/api/pois", poisRouter);
app.use("/api/geocode", geocode.router);

app.get("/", (req, res) => {
  res.render("index", { city: CITY });
});

app.get("/karlsruhe", (req, res) => {
  res.render("karlsruhe", { city: KARLSRUHE });
});

app.listen(3000, "0.0.0.0", () => {
  console.log(`StadtApp ${CITY.name} läuft auf Port 3000`);
});
