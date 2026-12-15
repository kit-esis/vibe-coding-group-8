// Adresssuche über OpenStreetMap Nominatim.
// Läuft über unseren Server, damit wir einen eindeutigen User-Agent senden
// (Nominatim-Nutzungsrichtlinie) und Ergebnisse kurz zwischenspeichern können.
const express = require("express");

const NOMINATIM = "https://nominatim.openstreetmap.org";
const USER_AGENT = "StadtApp-KIT-WI1-Gruppe8/1.0 (Lehrprojekt)";

const cache = new Map();
const CACHE_MAX = 500;

// Nominatim erlaubt höchstens 1 Anfrage pro Sekunde: Anfragen daher nacheinander,
// mit kurzem Abstand, und bei „429 Too Many Requests“ einmal erneut versuchen.
const MIN_GAP_MS = 1100;
let queue = Promise.resolve();
let lastRequest = 0;

function throttled(fn) {
  const run = queue.then(async () => {
    const wait = lastRequest + MIN_GAP_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastRequest = Date.now();
    return fn();
  });
  queue = run.catch(() => {});
  return run;
}

async function fetchNominatim(pathAndQuery, lang) {
  return fetch(`${NOMINATIM}${pathAndQuery}`, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": `${lang},de,en` },
    signal: AbortSignal.timeout(8000)
  });
}

async function nominatim(pathAndQuery, lang = "de") {
  const key = `${lang}|${pathAndQuery}`;
  if (cache.has(key)) return cache.get(key);
  let res = await throttled(() => fetchNominatim(pathAndQuery, lang));
  if (res.status === 429) res = await throttled(() => fetchNominatim(pathAndQuery, lang));
  if (!res.ok) throw new Error(`Nominatim antwortet mit ${res.status}`);
  const json = await res.json();
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, json);
  return json;
}

// Gut lesbare Adresse aus der Nominatim-Antwort bauen
function formatAddress(result) {
  const a = result.address || {};
  const street = [a.road || a.pedestrian || a.footway || a.square, a.house_number].filter(Boolean).join(" ");
  const place = a.city || a.town || a.village || a.municipality;
  const parts = [result.name && result.name !== street ? result.name : null, street, [a.postcode, place].filter(Boolean).join(" ")];
  const text = parts.filter(Boolean).join(", ");
  return text || result.display_name || "";
}

function createRouter() {
  const router = express.Router();

  router.get("/reverse", async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return res.status(400).json({ error: req.t("err.position") });
    try {
      const q = `/reverse?format=jsonv2&addressdetails=1&zoom=18&lat=${lat.toFixed(6)}&lon=${lng.toFixed(6)}`;
      const result = await nominatim(q, req.lang);
      if (result.error) return res.json({ address: "" });
      res.json({ address: formatAddress(result), raw: result.display_name });
    } catch (err) {
      console.error("Reverse-Geocoding fehlgeschlagen:", err.message);
      res.status(502).json({ error: req.t("err.geocode") });
    }
  });

  // Suche nach Adressen und Orten innerhalb der Stadt
  router.get("/search", async (req, res) => {
    const q = String(req.query.q || "").trim().slice(0, 120);
    if (q.length < 2) return res.json([]);
    try {
      const params = new URLSearchParams({
        format: "jsonv2",
        addressdetails: "1",
        limit: "6",
        q,
        viewbox: req.city.bbox.join(","),
        bounded: "1"
      });
      const results = await nominatim(`/search?${params}`, req.lang);
      res.json(results.map((r) => ({
        id: `${r.osm_type}-${r.osm_id}`,
        name: r.name || formatAddress(r).split(",")[0],
        address: formatAddress(r),
        type: r.type,
        lat: Number(r.lat),
        lng: Number(r.lon)
      })));
    } catch (err) {
      console.error("Adresssuche fehlgeschlagen:", err.message);
      res.status(502).json({ error: req.t("err.search") });
    }
  });

  return router;
}

module.exports = { createRouter, nominatim, formatAddress };
