// KI-Reiseführer: Fenster mit der Geschichte zu einem Ort (live gestreamt) und Vorlesen.
(function () {
  "use strict";

  const app = window.StadtApp;
  const el = (id) => document.getElementById(id);
  const win = el("story-window");
  if (!app || !win) return;
  const { t, icon } = app;

  const bodyEl = el("story-body");
  const textEl = el("story-text");
  const playBtn = el("story-play");
  const stopBtn = el("story-stop");
  const againBtn = el("story-again");
  const voiceNote = el("story-voice-note");
  const statusEl = el("story-status");

  // Ein einziges Audio-Element, damit die Freigabe unter iOS erhalten bleibt
  const audio = new Audio();
  const SILENCE = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";
  let unlocked = false;

  // Alles zur aktuellen Geschichte. Antworten zu einer alten Sitzung werden verworfen.
  let session = null;

  function endSession() {
    if (!session) return;
    session.abort.abort();
    session.audioAbort?.abort();
    audio.pause();
    if (session.url) {
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(session.url);
    }
    session = null;
  }

  function renderVoice() {
    const s = session;
    const ready = Boolean(s?.storyId && s.hasAudio);
    const voice = s?.voice || "idle";
    const [name, label] = {
      idle: ["volume", "story.read"],
      loading: [null, "story.synth"],
      playing: ["pause", "story.pause"],
      paused: ["play", "story.resume"]
    }[voice];
    playBtn.innerHTML = `${name ? icon(name) : '<span class="spinner"></span>'} <span></span>`;
    playBtn.lastElementChild.textContent = t(label);
    playBtn.disabled = !ready || voice === "loading";
    stopBtn.disabled = voice === "idle";
    againBtn.disabled = !s?.storyId;
  }

  function setVoice(voice) {
    session.voice = voice;
    renderVoice();
  }

  function note(message) {
    voiceNote.textContent = message || "";
    voiceNote.hidden = !message;
  }

  function showError(message) {
    el("story-thinking").hidden = true;
    textEl.classList.remove("streaming");
    el("story-error-text").textContent = message;
    el("story-error").hidden = false;
    bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function append(text) {
    const atBottom = bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight < 24;
    el("story-thinking").hidden = true;
    textEl.textContent += text; // bewusst nie innerHTML: der Text kommt von einer KI
    if (atBottom) bodyEl.scrollTop = bodyEl.scrollHeight;
  }

  function open(poi) {
    endSession();
    const s = (session = { poiId: poi.id, abort: new AbortController(), voice: "idle" });
    el("story-title").textContent = poi.title;
    textEl.textContent = "";
    textEl.classList.add("streaming");
    el("story-thinking").hidden = false;
    el("story-error").hidden = true;
    statusEl.textContent = "";
    note("");
    renderVoice();
    bodyEl.scrollTop = 0;
    win.classList.remove("behind");
    win.hidden = false;
    win.focus({ preventScroll: true });
    load(s);
  }

  function close() {
    endSession();
    win.hidden = true;
  }

  async function load(s) {
    try {
      const res = await fetch(`${app.api}/pois/${encodeURIComponent(s.poiId)}/story`, { method: "POST", signal: s.abort.signal });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (s === session) showError(data.error || t("err.story"));
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (s !== session) return;
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        const events = pending.split("\n\n");
        pending = events.pop();
        for (const event of events) {
          if (!event.startsWith("data: ")) continue;
          const data = JSON.parse(event.slice(6));
          if (data.type === "delta") append(data.text);
          else if (data.type === "error") return showError(data.message);
          else if (data.type === "done") {
            s.storyId = data.id;
            s.hasAudio = data.audio;
            textEl.classList.remove("streaming");
            statusEl.textContent = t("story.done");
            note(data.audio ? "" : t("story.noVoice"));
            renderVoice();
            return;
          }
        }
      }
      showError(t("err.story")); // Verbindung endete ohne Abschluss
    } catch (err) {
      if (s === session) showError(t("err.story"));
    }
  }

  async function start(s) {
    const playing = audio.play();
    setVoice("playing");
    try {
      await playing;
    } catch (err) {
      if (s !== session || err.name === "AbortError") return;
      setVoice("idle");
      note(t("story.playFail"));
    }
  }

  async function play() {
    const s = session;
    if (!s?.storyId || !s.hasAudio) return;
    if (s.voice === "playing") { audio.pause(); setVoice("paused"); return; }
    note("");
    if (s.url) return start(s); // schon geladen: fortsetzen oder noch einmal abspielen

    // iOS erlaubt Ton nur direkt aus einem Klick: hier kurz Stille abspielen
    if (!unlocked) {
      audio.src = SILENCE;
      audio.play().then(() => { unlocked = true; }).catch(() => {});
    }
    const abort = (s.audioAbort = new AbortController());
    setVoice("loading");
    try {
      // Als Blob laden: iOS bräuchte bei direkter URL Teilabfragen (Range)
      const res = await fetch(`/api/stories/${encodeURIComponent(s.storyId)}/audio`, { signal: abort.signal });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw Object.assign(new Error(data.error || t("err.tts")), { readable: true });
      }
      const blob = await res.blob();
      if (s !== session || abort.signal.aborted) return;
      s.url = URL.createObjectURL(blob);
      audio.src = s.url;
      await start(s);
    } catch (err) {
      if (s !== session || abort.signal.aborted) return;
      setVoice("idle");
      note(err.readable ? err.message : t("err.tts"));
    }
  }

  function stop() {
    if (!session) return;
    if (session.voice === "loading") session.audioAbort.abort();
    else {
      audio.pause();
      audio.currentTime = 0;
    }
    setVoice("idle");
  }

  // Auch Pausen von außen (Kopfhörer, Sperrbildschirm) spiegeln
  const ours = () => session?.url && audio.src === session.url;
  audio.addEventListener("ended", () => { if (ours()) setVoice("idle"); });
  audio.addEventListener("pause", () => { if (ours() && !audio.ended && session.voice === "playing") setVoice("paused"); });
  audio.addEventListener("play", () => { if (ours() && session.voice !== "playing") setVoice("playing"); });

  playBtn.addEventListener("click", play);
  stopBtn.addEventListener("click", stop);
  const retell = () => {
    const poi = session && app.getPoi(session.poiId);
    if (poi) open(poi);
    else close(); // der Ort wurde inzwischen gelöscht
  };
  againBtn.addEventListener("click", retell);
  el("story-retry").addEventListener("click", retell);
  el("story-close").addEventListener("click", close);

  document.addEventListener("click", (e) => {
    const button = e.target.closest('[data-action="tell-story"]');
    if (!button) return;
    const poi = app.getPoi(button.dataset.id);
    if (!poi) return;
    if (app.isMobile()) app.closePopup();
    open(poi);
  });

  window.StadtStory = {
    isOpen: () => !win.hidden,
    close,
    yield: () => win.classList.add("behind") // ein anderes Fenster wurde geöffnet
  };
  renderVoice();
})();
