const express = require("express");
const path = require("path");

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Stadt-Konfiguration
const CITY = {
  name: "Bilbao",
  center: [43.263, -2.935],
  zoom: 14
};

// Statische Dateien (eigenes CSS/JS und Leaflet aus node_modules)
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));

app.get("/", (req, res) => {
  res.render("index", { city: CITY });
});

app.listen(3000, "0.0.0.0", () => {
  console.log(`StadtApp ${CITY.name} läuft auf Port 3000`);
});
