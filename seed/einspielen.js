// Spielt die Startdaten (Sehenswürdigkeiten und Touren) über die API ein.
// Aufruf: node seed/einspielen.js [Basis-URL]   (Standard: http://localhost:3000)
// Orte, deren Titel es in der Stadt schon gibt, werden übersprungen.
const data = require("./sehenswuerdigkeiten.json");
const base = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");

async function api(method, path, body) {
  const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

(async () => {
  for (const [city, { pois, tours }] of Object.entries(data)) {
    if (city.startsWith("_")) continue;
    const existing = await api("GET", `/api/${city}/pois`);
    const idByKey = {};
    for (const p of pois) {
      const found = existing.find((e) => e.title === p.title);
      if (found) { idByKey[p.key] = found.id; continue; }
      const { key, ...body } = p;
      const created = await api("POST", `/api/${city}/pois`, { ...body, author: "StadtApp-Team" });
      idByKey[key] = created.id;
    }
    const existingTours = await api("GET", `/api/${city}/tours`);
    for (const tour of tours) {
      if (existingTours.some((e) => e.name === tour.name)) continue;
      await api("POST", `/api/${city}/tours`, { name: tour.name, description: tour.description, mode: tour.mode, poiIds: tour.stops.map((k) => idByKey[k]) });
    }
    console.log(`${city}: ${pois.length} Orte, ${tours.length} Tour(en) geprüft`);
  }
})().catch((err) => { console.error(err.message); process.exit(1); });
