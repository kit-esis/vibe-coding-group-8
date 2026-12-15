const express = require("express");
const path = require("path");
const store = require("./lib/store");
const poisRouter = require("./lib/pois");
const geocode = require("./lib/geocode");
const categoriesRouter = require("./lib/categories");
const routing = require("./lib/routing");
const toursRouter = require("./lib/tours");
const listsRouter = require("./lib/lists");
const { CITIES, CITY_LIST } = require("./lib/cities");
const i18n = require("./lib/i18n");

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.json({ limit: "100kb" }));
app.use(i18n.middleware);

store.data();
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));
app.use("/vendor/inter", express.static(path.join(__dirname, "node_modules/@fontsource-variable/inter")));
app.use("/api/categories", categoriesRouter);
app.use("/api/route", routing.router);

// Stadtbezogene Daten: /api/<stadt>/pois, /api/<stadt>/tours, /api/<stadt>/geocode
app.use("/api/:city", (req, res, next) => {
  const city = CITIES[req.params.city];
  if (!city) return next();
  req.city = city;
  next();
});
const requireCity = (req, res, next) => (req.city ? next() : res.status(404).json({ error: req.t("err.city") }));
app.use("/api/:city/pois", requireCity, poisRouter);
app.use("/api/:city/tours", requireCity, toursRouter);
app.use("/api/:city/lists", requireCity, listsRouter);
app.use("/api/:city/geocode", requireCity, geocode.createRouter());

// Feedback-Befragung zur Evaluation der StadtApp
app.get("/feedback", (req, res) => {
  const wanted = String(req.query.city || "").toLowerCase();
  res.render("feedback", { city: CITIES[wanted] || CITIES.bilbao });
});
app.get("/api/feedback", (req, res) => res.json(store.data().feedback || []));
app.post("/api/feedback", async (req, res) => {
  const body = req.body || {};
  const participant = String(body.participant || "").trim();
  if (!participant) return res.status(400).json({ error: "Bitte eine Person auswählen." });
  const answers = body.answers || {};
  const ids = ["usefulness1","usefulness2","usefulness3","usefulness4","ease1","ease2","ease3","ease4"];
  for (const id of ids) {
    const value = answers[id] && Number(answers[id].score);
    if (!Number.isInteger(value) || value < 1 || value > 7) return res.status(400).json({ error: "Bitte alle acht Aussagen mit 1 bis 7 bewerten." });
  }
  const record = {
    id: store.newId(), participant, participantName: String(body.participantName || "").trim().slice(0, 100),
    answers: Object.fromEntries(ids.map(id => [id, { score: Number(answers[id].score), reason: String(answers[id].reason || "").trim().slice(0, 2000) }])),
    additional: String(body.additional || "").trim().slice(0, 5000),
    createdAt: new Date().toISOString()
  };
  const db = store.data();
  if (!Array.isArray(db.feedback)) db.feedback = [];
  const existing = db.feedback.findIndex(item => item.participant === participant);
  if (existing >= 0) db.feedback[existing] = record;
  else db.feedback.push(record);
  await store.save();
  res.status(201).json(record);
});

// Startseite: Auswahl der Stadt
app.get("/", (req, res) => res.render("home", { cities: CITY_LIST }));

// Eine Seite pro Stadt: /bilbao, /karlsruhe, /heidelberg
app.get("/:city", (req, res, next) => {
  const city = CITIES[req.params.city.toLowerCase()];
  if (!city) return next();
  res.render("index", { city, cities: CITY_LIST, dict: i18n.DICT[req.lang], cityForms: i18n.CITY_FORMS[req.lang]?.[i18n.cityName(req.lang, city)] || {} });
});

app.listen(3000, "0.0.0.0", () => console.log("StadtApp läuft auf Port 3000"));
