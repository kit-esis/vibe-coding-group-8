const express = require("express");
const path = require("path");
const store = require("./lib/store");
const poisRouter = require("./lib/pois");
const geocode = require("./lib/geocode");
const categoriesRouter = require("./lib/categories");
const routing = require("./lib/routing");
const toursRouter = require("./lib/tours");
const listsRouter = require("./lib/lists");
const story = require("./lib/story");
const { CITIES, CITY_LIST } = require("./lib/cities");
const i18n = require("./lib/i18n");
const crypto = require("crypto");

const app = express();
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(i18n.middleware);

store.data();
app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/leaflet", express.static(path.join(__dirname, "node_modules/leaflet/dist")));
app.use("/vendor/inter", express.static(path.join(__dirname, "node_modules/@fontsource-variable/inter")));
app.use("/api/categories", categoriesRouter);
app.use("/api/route", routing.router);
// Vorlesen einer KI-Geschichte (muss vor /api/:city stehen)
app.get("/api/stories/:id/audio", story.audio);

// Stadtbezogene Daten: /api/<stadt>/pois, /api/<stadt>/tours, /api/<stadt>/geocode
app.use("/api/:city", (req, res, next) => {
  const city = CITIES[req.params.city];
  if (!city) return next();
  req.city = city;
  next();
});
const requireCity = (req, res, next) => (req.city ? next() : res.status(404).json({ error: req.t("err.city") }));
app.use("/api/:city/pois/:id/story", requireCity, story.router);
app.use("/api/:city/pois", requireCity, poisRouter);
app.use("/api/:city/tours", requireCity, toursRouter);
app.use("/api/:city/lists", requireCity, listsRouter);
app.use("/api/:city/geocode", requireCity, geocode.createRouter());

// Admin-Authentifizierung: signiertes, zeitlich begrenztes HttpOnly-Cookie.
const ADMIN_COOKIE = "stadtapp_admin";
const ADMIN_SESSION_MS = 8 * 60 * 60 * 1000;
// Das Passwort kommt ausschließlich aus der Umgebung (GitHub-Secret ADMIN_PASSWORD,
// siehe deploy.yml). Ohne Passwort bleibt der Adminbereich gesperrt.
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
// Ohne eigenen Wert gilt ein zufälliger Schlüssel: Nach jedem Neustart ist eine neue Anmeldung nötig.
const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString("hex");
const ADMIN_DISABLED = "Der Adminbereich ist gesperrt, weil auf dem Server kein Passwort eingerichtet ist.";
if (!ADMIN_PASSWORD) console.warn("ADMIN_PASSWORD fehlt: Der Adminbereich ist gesperrt.");
const loginAttempts = new Map();
function safeEqual(a, b) {
  const left = Buffer.from(String(a)); const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function adminToken(expires) {
  const payload = String(expires);
  const signature = crypto.createHmac("sha256", ADMIN_SESSION_SECRET).update(payload).digest("hex");
  return payload + "." + signature;
}
function validAdmin(req) {
  const password = ADMIN_PASSWORD;
  if (!password) return false;
  const token = req.cookies?.[ADMIN_COOKIE] || "";
  const parts = token.split(".");
  const expires = parts[0] || "";
  if (!/^\d+$/.test(expires) || Number(expires) < Date.now()) return false;
  const expected = crypto.createHmac("sha256", ADMIN_SESSION_SECRET).update(expires).digest("hex");
  return safeEqual(parts[1] || "", expected);
}
function requireAdmin(req, res, next) {
  if (!validAdmin(req)) return res.status(401).json({ error: "Bitte zuerst als Admin anmelden." });
  res.set("Cache-Control", "no-store");
  next();
}
app.use((req, res, next) => {
  const raw = req.headers.cookie || "";
  req.cookies = Object.fromEntries(raw.split(";").map(part => {
    const index = part.indexOf("=");
    return index < 0 ? ["", ""] : [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }).filter(([key]) => key));
  next();
});

// Feedback-Befragung zur Evaluation der StadtApp
app.get("/feedback", (req, res) => {
  const wanted = String(req.query.city || "").toLowerCase();
  res.render("feedback", { city: CITIES[wanted] || CITIES.bilbao });
});
// Öffentliche Auswertung enthält ausschließlich aggregierte Zahlen, keine Einzelantworten.
app.get("/api/feedback", (req, res) => {
  const records = store.data().feedback || [];
  const ids = ["usefulness1","usefulness2","usefulness3","usefulness4","ease1","ease2","ease3","ease4"];
  const average = questionIds => {
    const values = records.flatMap(record => questionIds.map(id => record.answers?.[id]?.score).filter(value => Number.isInteger(value) && value >= 1 && value <= 7));
    return { mean: values.length ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)) : null, count: values.length };
  };
  res.set("Cache-Control", "no-store");
  res.json({ participantCount: records.length, usefulness: average(ids.slice(0, 4)), ease: average(ids.slice(4)), questions: Object.fromEntries(ids.map(id => [id, average([id])])) });
});
app.get("/admin", (req, res) => {
  res.set("Cache-Control", "no-store");
  if (validAdmin(req)) return res.redirect("/admin/feedback");
  if (!ADMIN_PASSWORD) return res.status(503).render("admin-login", { error: ADMIN_DISABLED });
  res.render("admin-login", { error: "" });
});
app.post("/admin/login", (req, res) => {
  const password = ADMIN_PASSWORD;
  // Wichtig: Ein leeres Passwort darf nie als gültige Anmeldung zählen.
  if (!password) return res.status(503).render("admin-login", { error: ADMIN_DISABLED });
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const attempt = loginAttempts.get(ip) || { count: 0, since: Date.now() };
  if (Date.now() - attempt.since > 15 * 60 * 1000) { attempt.count = 0; attempt.since = Date.now(); }
  if (attempt.count >= 10) return res.status(429).render("admin-login", { error: "Zu viele Versuche. Bitte in 15 Minuten erneut versuchen." });
  if (!safeEqual(req.body.password || "", password)) {
    attempt.count += 1; loginAttempts.set(ip, attempt);
    return res.status(401).render("admin-login", { error: "Das Passwort ist leider falsch." });
  }
  loginAttempts.delete(ip);
  const cookie = ADMIN_COOKIE + "=" + encodeURIComponent(adminToken(Date.now() + ADMIN_SESSION_MS)) + "; HttpOnly; SameSite=Strict; Path=/; Max-Age=" + Math.floor(ADMIN_SESSION_MS / 1000) + (process.env.NODE_ENV === "production" ? "; Secure" : "");
  res.setHeader("Set-Cookie", cookie);
  res.redirect("/admin/feedback");
});
app.post("/admin/logout", (req, res) => {
  res.setHeader("Set-Cookie", ADMIN_COOKIE + "=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" + (process.env.NODE_ENV === "production" ? "; Secure" : ""));
  res.redirect("/admin");
});
app.get("/admin/feedback", (req, res) => {
  if (!validAdmin(req)) return res.redirect("/admin");
  res.set("Cache-Control", "no-store");
  res.render("admin-feedback");
});
app.get("/api/admin/feedback", requireAdmin, (req, res) => res.json(store.data().feedback || []));

app.post("/api/feedback", async (req, res) => {
  const body = req.body || {};
  const answers = body.answers || {};
  const ids = ["usefulness1","usefulness2","usefulness3","usefulness4","ease1","ease2","ease3","ease4"];
  for (const id of ids) {
    const value = answers[id] && Number(answers[id].score);
    if (!Number.isInteger(value) || value < 1 || value > 7) return res.status(400).json({ error: "Bitte alle acht Aussagen mit 1 bis 7 bewerten." });
  }
  const record = {
    id: store.newId(),
    answers: Object.fromEntries(ids.map(id => [id, { score: Number(answers[id].score), reason: String(answers[id].reason || "").trim().slice(0, 2000) }])),
    additional: String(body.additional || "").trim().slice(0, 5000),
    createdAt: new Date().toISOString()
  };
  const db = store.data();
  if (!Array.isArray(db.feedback)) db.feedback = [];
  db.feedback.push(record);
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
