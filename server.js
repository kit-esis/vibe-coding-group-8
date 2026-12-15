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

const CITY = { name: "Bilbao", center: [43.263, -2.935], zoom: 14, bbox: [-3.02, 43.21, -2.86, 43.30] };
const KARLSRUHE = { name: "Karlsruhe", center: [49.009, 8.407], zoom: 14, bbox: [8.28, 48.91, 8.56, 49.08] };
store.data();
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));
app.use("/api/categories", categoriesRouter);
app.use("/api/pois", poisRouter);
app.use("/api/tours", toursRouter);
app.use("/api/geocode", geocode.createRouter(CITY));
app.use("/api/route", routing.router);

// Feedback-Befragung zur Evaluation der StadtApp
app.get("/feedback", (req, res) => res.render("feedback", { city: req.query.city === "Karlsruhe" ? KARLSRUHE : CITY }));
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

const CITY_CHOICES = [
  { name: "Bilbao", path: "/bilbao", icon: "🏙️", color: "#b30d2b", text: "Guggenheim, Casco Viejo, Pintxos – Bilbao neu entdecken." },
  { name: "Karlsruhe", path: "/karlsruhe", icon: "🏰", color: "#1f6b50", text: "Die Fächerstadt rund um Schloss und KIT." }
];
app.get("/", (req, res) => res.render("home", { cities: CITY_CHOICES }));
app.get("/bilbao", (req, res) => res.render("index", { city: CITY }));
app.get("/karlsruhe", (req, res) => res.render("karlsruhe", { city: KARLSRUHE }));
app.listen(3000, "0.0.0.0", () => console.log("StadtApp läuft auf Port 3000"));
