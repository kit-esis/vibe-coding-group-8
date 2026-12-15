// Einfacher JSON-Datenspeicher.
// Alle Daten der App liegen in EINER JSON-Datei im Ordner DATA_DIR.
// Im Docker-Container ist das /app/data, ein Docker-Volume (siehe docker-compose.yml),
// damit die Daten Neustarts und neue Deployments überstehen.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const EMPTY_DB = { pois: [] };

let db = null;
let writeChain = Promise.resolve();

function load() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      db = { ...EMPTY_DB, ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) };
    } catch (err) {
      // Defekte Datei nicht überschreiben, sondern sichern und neu beginnen
      const backup = `${DB_FILE}.broken-${Date.now()}`;
      fs.copyFileSync(DB_FILE, backup);
      console.error(`db.json konnte nicht gelesen werden, Sicherung unter ${backup}`, err);
      db = structuredClone(EMPTY_DB);
    }
  } else {
    db = structuredClone(EMPTY_DB);
    saveSync();
  }
  console.log(`Daten geladen aus ${DB_FILE} (${db.pois.length} POIs)`);
}

function saveSync() {
  const tmp = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

// Schreibvorgänge nacheinander ausführen und atomar speichern (erst .tmp, dann umbenennen)
function save() {
  writeChain = writeChain.then(() => saveSync()).catch((err) => console.error("Speichern fehlgeschlagen", err));
  return writeChain;
}

function newId() {
  return crypto.randomUUID();
}

function data() {
  if (!db) load();
  return db;
}

module.exports = { data, save, newId, DB_FILE };
