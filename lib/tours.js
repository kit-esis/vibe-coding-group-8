// REST-API für Touren: eine Tour ist eine Abfolge von mindestens zwei POIs.
const express = require("express");
const store = require("./store");

const router = express.Router();
const MODES = ["foot", "bike", "car"];
const MAX_STOPS = 25;

function validate(body, city) {
  const name = String(body.name ?? "").trim().slice(0, 120);
  if (!name) return { error: "Bitte einen Namen für die Tour angeben." };

  const mode = MODES.includes(body.mode) ? body.mode : "foot";

  if (!Array.isArray(body.poiIds)) return { error: "Bitte mindestens zwei Orte auswählen." };
  const existing = new Set(store.data().pois.filter((p) => p.city === city.id).map((p) => p.id));
  const poiIds = body.poiIds.map(String).filter((id) => existing.has(id));
  if (poiIds.length < 2) return { error: "Eine Tour braucht mindestens zwei Orte." };
  if (poiIds.length > MAX_STOPS) return { error: `Eine Tour kann höchstens ${MAX_STOPS} Orte haben.` };
  // Derselbe Ort darf nicht direkt zweimal hintereinander vorkommen
  if (poiIds.some((id, i) => i > 0 && poiIds[i - 1] === id)) {
    return { error: "Derselbe Ort kann nicht zweimal direkt hintereinander besucht werden." };
  }

  const description = String(body.description ?? "").trim().slice(0, 1000);
  return { tour: { name, mode, poiIds, description } };
}

const findTour = (req) => store.data().tours.find((t) => t.id === req.params.id && t.city === req.city.id);

router.get("/", (req, res) => {
  res.json(store.data().tours.filter((t) => t.city === req.city.id));
});

router.post("/", async (req, res) => {
  const { tour, error } = validate(req.body || {}, req.city);
  if (error) return res.status(400).json({ error });
  const now = new Date().toISOString();
  const created = { id: store.newId(), city: req.city.id, ...tour, createdAt: now, updatedAt: now };
  store.data().tours.push(created);
  await store.save();
  res.status(201).json(created);
});

router.put("/:id", async (req, res) => {
  const existing = findTour(req);
  if (!existing) return res.status(404).json({ error: "Tour nicht gefunden." });
  const { tour, error } = validate(req.body || {}, req.city);
  if (error) return res.status(400).json({ error });
  Object.assign(existing, tour, { updatedAt: new Date().toISOString() });
  await store.save();
  res.json(existing);
});

router.delete("/:id", async (req, res) => {
  const tours = store.data().tours;
  const index = tours.findIndex((t) => t.id === req.params.id && t.city === req.city.id);
  if (index === -1) return res.status(404).json({ error: "Tour nicht gefunden." });
  tours.splice(index, 1);
  await store.save();
  res.status(204).end();
});

module.exports = router;
