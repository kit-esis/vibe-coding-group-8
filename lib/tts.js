// Sprachausgabe auf dem Server mit sherpa-onnx und Piper-Stimmen. Alles bleibt im Arbeitsspeicher.
// sherpa-onnx-node ist in package.json exakt auf 1.13.8 festgelegt: Version 2 hat die Texteingabe
// für Piper-Modelle entfernt. Nicht ohne Anpassung dieser Datei aktualisieren.
const fs = require("fs");
const path = require("path");
const v8 = require("v8");
const vm = require("vm");

const TTS_DIR = process.env.TTS_DIR || path.join(__dirname, "..", "models");
// Die Stimmen werden beim Bauen des Docker-Images geladen (siehe Dockerfile)
const VOICES = {
  de: "vits-piper-de_DE-thorsten-medium",
  en: "vits-piper-en_GB-alan-medium",
  es: "vits-piper-es_ES-davefx-medium",
  eu: "vits-piper-eu_ES-antton-medium"
};
const MAX_WAITING = 5;

let sherpa; // undefined = noch nicht versucht, null = nicht installiert
function loadSherpa() {
  if (sherpa === undefined) {
    try { sherpa = require("sherpa-onnx-node"); }
    catch (err) {
      sherpa = null;
      console.warn("Sprachausgabe nicht verfügbar: sherpa-onnx-node konnte nicht geladen werden.", err.code || "");
    }
  }
  return sherpa;
}

function modelFiles(lang) {
  const name = VOICES[lang];
  if (!name) return null;
  const dir = path.join(TTS_DIR, name);
  return {
    model: path.join(dir, `${name.replace("vits-piper-", "")}.onnx`),
    tokens: path.join(dir, "tokens.txt"),
    dataDir: path.join(dir, "espeak-ng-data")
  };
}

function available(lang) {
  const files = modelFiles(lang);
  return Boolean(files && Object.values(files).every((file) => fs.existsSync(file)) && loadSherpa());
}

// Node sieht den nativen Speicher eines Modells (rund 150 MB) nicht und räumt deshalb zu spät auf.
// Ohne erzwungene Speicherbereinigung wächst der Verbrauch bei jedem Sprachwechsel.
v8.setFlagsFromString("--expose-gc");
const collectGarbage = vm.runInNewContext("gc");

// Nur das Modell der zuletzt benutzten Sprache bleibt im Speicher
let current = null; // { lang, engine }
async function engineFor(lang) {
  if (current?.lang === lang) return current.engine;
  if (current) {
    current = null;
    await new Promise(setImmediate);
    collectGarbage(); // altes Modell freigeben, bevor das neue geladen wird
  }
  const engine = await loadSherpa().OfflineTts.createAsync({
    model: { vits: modelFiles(lang), numThreads: 1, provider: "cpu" },
    maxNumSentences: 1
  });
  current = { lang, engine };
  return engine;
}

// 16-Bit-PCM, mono
function toWav(samples, sampleRate) {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM
  wav.writeUInt16LE(1, 22); // mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  }
  return wav;
}

// Warteschlange: immer nur eine Synthese gleichzeitig
let queue = Promise.resolve();
let waiting = 0;
let busy = false;

// Liefert die WAV-Datei als Buffer oder null, wenn niemand mehr darauf wartet.
function synthesize(text, lang, isGone = () => false) {
  if (busy && waiting >= MAX_WAITING) return Promise.reject(Object.assign(new Error("Warteschlange voll"), { code: "BUSY" }));
  waiting++;
  const job = queue.then(async () => {
    waiting--;
    if (isGone()) return null;
    busy = true;
    try {
      const engine = await engineFor(lang);
      const { samples, sampleRate } = await engine.generateAsync({ text, sid: 0, speed: 1, enableExternalBuffer: false });
      if (!samples?.length) throw new Error("Keine Audiodaten erzeugt");
      return toWav(samples, sampleRate);
    } finally {
      busy = false;
    }
  });
  queue = job.catch(() => {}); // ein Fehler darf die Warteschlange nicht blockieren
  return job;
}

module.exports = { available, synthesize };
