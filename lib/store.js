// Einfacher JSON-Datenspeicher für alle App-Daten.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const DEFAULT_CATEGORY_ID = "sonstiges";
const DEFAULT_CATEGORIES = [
  { id: "sehenswuerdigkeit", name: "Sehenswürdigkeit", color: "#c62828", icon: "🏛️" },
  { id: "park", name: "Park", color: "#2e7d32", icon: "🌳" },
  { id: "restaurant", name: "Restaurant", color: "#ef6c00", icon: "🍽️" },
  { id: "pintxos", name: "Pintxo-Bar", color: "#ad1457", icon: "🍢", cities: ["bilbao"] },
  { id: "kneipe", name: "Kneipe & Bar", color: "#ad1457", icon: "🍺", cities: ["karlsruhe", "heidelberg"] },
  { id: "cafe", name: "Café", color: "#6d4c41", icon: "☕" },
  { id: "kultur", name: "Kultur", color: "#6a1b9a", icon: "🎭" },
  { id: "bildung", name: "Bildung", color: "#1565c0", icon: "🎓" },
  { id: "sport", name: "Sport", color: "#00838f", icon: "⚽" },
  { id: DEFAULT_CATEGORY_ID, name: "Sonstiges", color: "#546e7a", icon: "📍" }
];
const EMPTY_DB = { categories: [], pois: [], tours: [], feedback: [], lists: [] };
let db = null;
let writeChain = Promise.resolve();
function migrate() {
  let changed = false;
  for (const key of Object.keys(EMPTY_DB)) if (!Array.isArray(db[key])) { db[key] = []; changed = true; }
  for (const cat of DEFAULT_CATEGORIES) {
    const existing = db.categories.find(c => c.id === cat.id);
    if (!existing) { db.categories.push({ ...cat }); changed = true; }
    else if (JSON.stringify(existing.cities) !== JSON.stringify(cat.cities)) { existing.cities = cat.cities; changed = true; }
  }
  const ids = new Set(db.categories.map(c => c.id));
  for (const poi of db.pois) if (!poi.categoryId || !ids.has(poi.categoryId)) { poi.categoryId = DEFAULT_CATEGORY_ID; changed = true; }
  // Seit es mehrere Städte gibt, gehört jeder POI und jede Tour zu einer Stadt (ältere Daten: Bilbao)
  for (const item of [...db.pois, ...db.tours, ...db.lists]) if (!item.city) { item.city = "bilbao"; changed = true; }
  return changed;
}
function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try { db = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); }
    catch (err) {
      const backup = `${DB_FILE}.broken-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`db.json konnte nicht gelesen werden, Sicherung unter ${backup}`, err);
      db = structuredClone(EMPTY_DB);
    }
  } else db = structuredClone(EMPTY_DB);
  if (migrate() || !fs.existsSync(DB_FILE)) saveSync();
  console.log(`Daten geladen aus ${DB_FILE} (${db.pois.length} POIs, ${db.tours.length} Touren)`);
}
function saveSync() {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}
function save() {
  writeChain = writeChain.then(() => saveSync()).catch(err => console.error("Speichern fehlgeschlagen", err));
  return writeChain;
}
function newId() { return crypto.randomUUID(); }
function data() { if (!db) load(); return db; }
module.exports = { data, save, newId, DB_FILE, DEFAULT_CATEGORY_ID };
