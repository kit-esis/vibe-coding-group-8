// Stadtbezogene eigene POI-Listen
const express = require("express");
const store = require("./store");
const router = express.Router();
const cityLists = req => store.data().lists.filter(list => list.city === req.city.id);
router.get("/", (req, res) => res.json(cityLists(req)));
router.post("/", async (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 80);
  if (!name) return res.status(400).json({ error: "Bitte gib deiner Liste einen Namen." });
  const list = { id: store.newId(), city: req.city.id, name, poiIds: [], createdAt: new Date().toISOString() };
  store.data().lists.push(list);
  await store.save();
  res.status(201).json(list);
});
router.put("/:id", async (req, res) => {
  const list = cityLists(req).find(item => item.id === req.params.id);
  if (!list) return res.status(404).json({ error: "Liste nicht gefunden." });
  if (req.body?.name !== undefined) {
    const name = String(req.body.name).trim().slice(0, 80);
    if (!name) return res.status(400).json({ error: "Der Listenname darf nicht leer sein." });
    list.name = name;
  }
  if (req.body?.poiIds !== undefined) {
    if (!Array.isArray(req.body.poiIds)) return res.status(400).json({ error: "Ungültige Ortsauswahl." });
    const valid = new Set(store.data().pois.filter(p => p.city === req.city.id).map(p => p.id));
    list.poiIds = [...new Set(req.body.poiIds.map(String).filter(id => valid.has(id)))];
  }
  await store.save();
  res.json(list);
});
router.delete("/:id", async (req, res) => {
  const lists = store.data().lists;
  const index = lists.findIndex(item => item.id === req.params.id && item.city === req.city.id);
  if (index < 0) return res.status(404).json({ error: "Liste nicht gefunden." });
  lists.splice(index, 1);
  await store.save();
  res.status(204).end();
});
module.exports = router;
