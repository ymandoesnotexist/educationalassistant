(() => {
  'use strict';

  const video = document.getElementById('cam');
  const canvas = document.getElementById('canvas');
  const statusEl = document.getElementById('status');
  const answerEl = document.getElementById('answer');
  const btnCapture = document.getElementById('btn-capture');
  const btnLive = document.getElementById('btn-live');
  const btnRepeat = document.getElementById('btn-repeat');
  const btnStop = document.getElementById('btn-stop');
  const btnCamera = document.getElementById('btn-camera');
  const btnClear = document.getElementById('btn-clear');

  const LEDGER_KEY = 'page-reader-ledger-v1';
  let ledger = loadLedger();
  let lastHash = null;
  let lastSpoken = '';
  let liveTimer = null;
  let captureBusy = false;
  let wakeLock = null;

  function loadLedger() {
    try { return JSON.parse(localStorage.getItem(LEDGER_KEY)) || { pages: {} }; }
    catch { return { pages: {} }; }
  }
  function saveLedger() { localStorage.setItem(LEDGER_KEY, JSON.stringify(ledger)); }
  function ledgerForPrompt() {
    const out = { pages: {} };
    for (const [pid, p] of Object.entries(ledger.pages || {})) out.pages[pid] = { covered: p.covered || [] };
    return out;
  }
  function setStatus(s) { statusEl.textContent = s; }
  function setAnswer(s) { answerEl.textContent = s; }

  // ---- Speech ----
  let voices = [];
  function loadVoices() { voices = speechSynthesis.getVoices() || []; }
  speechSynthesis.onvoiceschanged = loadVoices;
  loadVoices();

  function pickVoice() {
    const en = voices.filter(v => /^en/i.test(v.lang));
    return en.find(v => /Samantha|Google US English|en-US/i.test(v.name + ' ' + v.lang)) || en[0] || voices[0] || null;
  }

  function speak(text) {
    if (!text) return;
    lastSpoken = text;
    speechSynthesis.cancel();
    const v = pickVoice();
    const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
    for (const s of sentences) {
      const u = new SpeechSynthesisUtterance(s.trim());
      if (v) u.voice = v;
      u.rate = 0.88;
      u.pitch = 1;
      speechSynthesis.speak(u);
    }
  }

  btnStop.addEventListener('click', () => { speechSynthesis.cancel(); setStatus('audio stopped'); });
  btnRepeat.addEventListener('click', () => { if (lastSpoken) { speak(lastSpoken); setStatus('repeating'); } });
  btnClear.addEventListener('click', () => { ledger = { pages: {} }; saveLedger(); lastHash = null; setStatus('ledger cleared'); });

  // ---- Camera ----
  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });
      video.srcObject = stream;
      await video.play();
      setStatus('camera ready');
    } catch (e) {
      setStatus('camera error: ' + (e.message || e));
    }
  }
  btnCamera.addEventListener('click', startCamera);

  function waitForVideo() {
    return new Promise(res => {
      if (video.readyState >= 2 && video.videoWidth) return res();
      video.addEventListener('loadeddata', () => res(), { once: true });
    });
  }

  function grabFrame() {
    const w = video.videoWidth || 1280, h = video.videoHeight || 1280;
    const scale = Math.min(1, 1280 / Math.max(w, h));
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function dHash(srcCanvas) {
    const w = 9, h = 8;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    let bits = '';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w - 1; x++) {
        const i = (y * w + x) * 4, j = (y * w + x + 1) * 4;
        const a = d[i]*0.299 + d[i+1]*0.587 + d[i+2]*0.114;
        const b = d[j]*0.299 + d[j+1]*0.587 + d[j+2]*0.114;
        bits += a > b ? '1' : '0';
      }
    }
    let hex = '';
    for (let i = 0; i < bits.length; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  }

  async function ensureWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } catch {}
  }

  async function analyzeCurrent({ force = false } = {}) {
    if (captureBusy) return;
    if (!video.videoWidth) { setStatus('camera not ready'); return; }
    captureBusy = true;
    try {
      await ensureWakeLock();
      const c = grabFrame();
      const hash = dHash(c);
      if (!force && hash === lastHash) { setStatus('same page — skipped'); captureBusy = false; return; }
      lastHash = hash;

      const base64 = c.toDataURL('image/jpeg', 0.72).split(',')[1];
      setStatus('sending to Claude…');
      setAnswer('');

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          image: base64,
          mimeType: 'image/jpeg',
          ledger: ledgerForPrompt(),
          mission: 'Page-by-page reading assistance. Speak answers slowly.',
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error((j.error && (j.error.message || JSON.stringify(j.error))) || 'request failed');

      const parsed = j.parsed;
      if (!parsed) { setStatus('non-JSON response'); setAnswer(j.raw || ''); captureBusy = false; return; }

      if (parsed.needs_retake) {
        const msg = parsed.spoken_text || 'Retake the photo, the page is unclear.';
        setAnswer(msg); speak(msg); setStatus('retake requested'); captureBusy = false; return;
      }

      const pid = parsed.page_id || 'unknown';
      ledger.pages[pid] = ledger.pages[pid] || { covered: [] };
      for (const q of (parsed.questions || [])) {
        if (q.q_id && (q.confidence === undefined || q.confidence >= 0.5)) {
          if (!ledger.pages[pid].covered.includes(q.q_id)) ledger.pages[pid].covered.push(q.q_id);
        }
      }
      saveLedger();

      const out = parsed.spoken_text || (parsed.questions || []).map(q => q.answer).join(' ');
      setAnswer(out);
      setStatus('speaking');
      speak(out);
    } catch (e) {
      setStatus('error: ' + (e.message || e));
    } finally {
      captureBusy = false;
    }
  }

  btnCapture.addEventListener('click', () => analyzeCurrent({ force: true }));

  btnLive.addEventListener('click', () => {
    if (liveTimer) {
      clearInterval(liveTimer); liveTimer = null;
      btnLive.textContent = 'Live: Off';
      setStatus('live off');
    } else {
      btnLive.textContent = 'Live: On';
      setStatus('live on — every 4s');
      ensureWakeLock();
      liveTimer = setInterval(() => analyzeCurrent({ force: false }), 4000);
    }
  });

  (async () => {
    await startCamera();
    await waitForVideo();
    setStatus('ready');
  })();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
})();