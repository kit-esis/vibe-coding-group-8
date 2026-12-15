// Routenberechnung über das OSRM-Routing von OpenStreetMap (routing.openstreetmap.de).
// Wird für „Route hierher“ und für Touren (mehrere Wegpunkte) verwendet.
const express = require("express");

const OSRM = "https://routing.openstreetmap.de";
const PROFILES = { foot: "routed-foot", bike: "routed-bike", car: "routed-car" };
const USER_AGENT = "StadtApp-KIT-WI1-Gruppe8/1.0 (Lehrprojekt)";

const cache = new Map();
const CACHE_MAX = 300;

async function route(mode, points) {
  const profile = PROFILES[mode];
  if (!profile) throw Object.assign(new Error("Unbekannte Fortbewegungsart."), { status: 400 });
  const coords = points.map(([lat, lng]) => `${lng.toFixed(6)},${lat.toFixed(6)}`).join(";");
  const key = `${profile}/${coords}`;
  if (cache.has(key)) return cache.get(key);

  const url = `${OSRM}/${profile}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: AbortSignal.timeout(15000) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.code !== "Ok" || !json.routes?.length) {
    throw Object.assign(new Error(json.message || "Keine Route gefunden."), { status: 502 });
  }
  const r = json.routes[0];
  const result = {
    distance: r.distance, // Meter
    duration: r.duration, // Sekunden
    // GeoJSON liefert [lng, lat]; Leaflet braucht [lat, lng]
    path: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    legs: r.legs.map((l) => ({ distance: l.distance, duration: l.duration })),
    steps: r.legs.flatMap((leg) => leg.steps.map((s) => ({
      distance: s.distance,
      duration: s.duration,
      name: s.name || "",
      maneuver: {
        type: s.maneuver.type,
        modifier: s.maneuver.modifier || "",
        exit: s.maneuver.exit || null
      }
    })))
  };
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, result);
  return result;
}

function parsePoints(value) {
  // Format: "lat,lng;lat,lng;…"
  const points = String(value || "").split(";").map((p) => p.split(",").map(Number));
  const valid = points.length >= 2 && points.length <= 25 &&
    points.every((p) => p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180);
  return valid ? points : null;
}

const router = express.Router();

router.get("/", async (req, res) => {
  const points = parsePoints(req.query.points);
  if (!points) return res.status(400).json({ error: "Ungültige Wegpunkte." });
  try {
    res.json(await route(String(req.query.mode || "foot"), points));
  } catch (err) {
    console.error("Routing fehlgeschlagen:", err.message);
    res.status(err.status || 502).json({ error: err.status === 400 ? err.message : "Route konnte nicht berechnet werden." });
  }
});

module.exports = { router, route };
