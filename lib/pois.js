// REST-API für Points of Interest (POIs)
const express = require("express");
const store = require("./store");

const router = express.Router();

const LIMITS = { title: 120, description: 2000, address: 300, author: 80 };

function cleanText(value, max) {
  return String(value ?? "").trim().slice(0, max);
}

// Prüft die Eingaben und liefert entweder { poi } oder { error }
function validate(req, body, { partial = false } = {}) {
  const out = {};
  for (const key of Object.keys(LIMITS)) {
    if (!partial || body[key] !== undefined) out[key] = cleanText(body[key], LIMITS[key]);
  }
  if ((!partial || out.title !== undefined) && !out.title) return { error: req.t("err.title") };

  if (!partial || body.categoryId !== undefined) {
    const id = String(body.categoryId ?? "");
    out.categoryId = store.data().categories.some((c) => c.id === id) ? id : store.DEFAULT_CATEGORY_ID;
  }

  if (!partial || body.lat !== undefined || body.lng !== undefined) {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { error: req.t("err.position") };
    }
    out.lat = lat;
    out.lng = lng;
  }
  return { poi: out };
}

// Nur POIs der aktuellen Stadt (req.city wird in server.js gesetzt)
const cityPois = (req) => store.data().pois.filter((p) => p.city === req.city.id);
const findPoi = (req) => store.data().pois.find((p) => p.id === req.params.id && p.city === req.city.id);

router.get("/", (req, res) => {
  res.json(cityPois(req));
});

router.get("/:id", (req, res) => {
  const poi = findPoi(req);
  if (!poi) return res.status(404).json({ error: req.t("err.poiNotFound") });
  res.json(poi);
});

router.post("/", async (req, res) => {
  const { poi, error } = validate(req, req.body || {});
  if (error) return res.status(400).json({ error });
  const now = new Date().toISOString();
  const created = { id: store.newId(), city: req.city.id, ...poi, createdAt: now, updatedAt: now };
  store.data().pois.push(created);
  await store.save();
  res.status(201).json(created);
});

router.put("/:id", async (req, res) => {
  const existing = findPoi(req);
  if (!existing) return res.status(404).json({ error: req.t("err.poiNotFound") });
  const { poi, error } = validate(req, req.body || {}, { partial: true });
  if (error) return res.status(400).json({ error });
  Object.assign(existing, poi, { updatedAt: new Date().toISOString() });
  await store.save();
  res.json(existing);
});

router.delete("/:id", async (req, res) => {
  const pois = store.data().pois;
  const index = pois.findIndex((p) => p.id === req.params.id && p.city === req.city.id);
  if (index === -1) return res.status(404).json({ error: req.t("err.poiNotFound") });
  const [removed] = pois.splice(index, 1);
  // Gelöschten Ort auch aus allen Touren entfernen
  for (const tour of store.data().tours) {
    tour.poiIds = tour.poiIds.filter((id) => id !== removed.id)
      .filter((id, i, arr) => i === 0 || arr[i - 1] !== id);
  }
  await store.save();
  res.status(204).end();
});

module.exports = router;
