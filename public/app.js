import { SIZE, signature, similarity } from './frames.js';

const $ = id => document.getElementById(id);
const video = $('cam'), shot = $('shot'), canvas = $('canvas');

const LEDGER_KEY = 'page-reader-ledger-v2';
const CODE_KEY = 'page-reader-access-code';
const LIVE_EVERY_MS = 500;    // how often Live mode looks at the camera (looking is free)
const LIVE_MAX_READS = 30;    // Live mode turns itself off after this many paid reads
const SAME_PAGE = 0.5;        // similarity below this means the page was turned or moved away
const HELD_STILL = 0.7;       // similarity above this, between two looks, means the page is steady
const LIVE_CROP = 0.6;        // compare only the middle of the frame, where the text is
const SPEECH_RATE = 0.68;     // 1 is the phone's normal speaking speed, lower is slower
const MAX_EDGE = 1568;        // longest side of the photo sent to the model

let busy = false;
let lastSpoken = '';
let stream = null;
let wakeLock = null;

// Storage can be blocked (private browsing), so never depend on it.
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* fine */ } },
};

const setStatus = s => { $('status').textContent = s; };

// ---- Which pages and questions have been read ----
let ledger = loadLedger();
function loadLedger() {
  try {
    const l = JSON.parse(store.get(LEDGER_KEY));
    if (l && l.pages && typeof l.pages === 'object') return l;
  } catch { /* start fresh */ }
  return { pages: {} };
}
function remember(page) {
  if (!page.page_id) return; // without a page number, "question 1" could be any page
  const known = new Set(ledger.pages[page.page_id]?.covered);
  for (const q of page.questions) if (q.q_id && (q.confidence ?? 1) >= 0.5) known.add(q.q_id);
  ledger.pages[page.page_id] = { covered: [...known] };
  store.set(LEDGER_KEY, JSON.stringify(ledger));
}

// ---- Speech ----
const synth = window.speechSynthesis;
function pickVoice() {
  const en = synth.getVoices().filter(v => /^en/i.test(v.lang));
  return en.find(v => /Samantha|Google US English/i.test(v.name)) || en.find(v => /en[-_]US/i.test(v.lang)) || en[0] || null;
}
function unlockSpeech() { // phones only allow speech that starts from a tap
  if (!synth || synth.speaking) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  synth.speak(u);
}
function speak(text) {
  if (!text) return;
  lastSpoken = text;
  if (!synth) return;
  synth.cancel();
  const voice = pickVoice();
  for (const s of text.split(/(?<=[.!?])\s+/)) { // needs a space, so "3.5" stays whole
    if (!s.trim()) continue;
    const u = new SpeechSynthesisUtterance(s.trim());
    if (voice) u.voice = voice;
    u.lang = voice?.lang || 'en-US';
    u.rate = SPEECH_RATE;
    synth.speak(u);
  }
}
const isSpeaking = () => Boolean(synth && (synth.speaking || synth.pending));

// ---- Camera ----
async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('The camera needs HTTPS or localhost. You can still use Choose photo.');
    return false;
  }
  try {
    stream?.getTracks().forEach(t => t.stop());
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1920 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play();
    setStatus('Ready.');
    return true;
  } catch (e) {
    setStatus(e.name === 'NotAllowedError' ? 'Camera permission is off. You can still use Choose photo.' : 'No camera found. You can still use Choose photo.');
    return false;
  }
}
const cameraOn = () => Boolean(video.videoWidth && stream?.active);

function showCamera() {
  if (shot.src) URL.revokeObjectURL(shot.src);
  shot.removeAttribute('src');
  shot.hidden = true;
  video.hidden = false;
}

function frameSignature() {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  const side = Math.min(video.videoWidth, video.videoHeight) * LIVE_CROP;
  ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, SIZE, SIZE);
  return signature(ctx.getImageData(0, 0, SIZE, SIZE).data);
}

function toBase64(source, w, h) {
  const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // transparent images would otherwise turn black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
}

// ---- Reading a page ----
async function request(body, retried = false) {
  const headers = { 'content-type': 'application/json' };
  const code = store.get(CODE_KEY) || request.code;
  if (code) headers['x-access-code'] = encodeURIComponent(code);
  const res = await fetch('/api/analyze', { method: 'POST', headers, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401 && !retried) {
    const entered = prompt('Access code (the one you chose during setup, or shown in the terminal):');
    if (entered) {
      request.code = entered.trim();
      store.set(CODE_KEY, request.code);
      return request(body, true);
    }
  }
  if (!res.ok) throw new Error(j.error || `Request failed (${res.status})`);
  return j;
}

/** Returns true if the page was read, false if it failed. */
async function read(image, { skipCovered = false, sample = false } = {}) {
  busy = true;
  for (const id of ['btn-capture', 'btn-upload', 'btn-sample']) $(id).disabled = true;
  setStatus('Reading the page…');
  try {
    const { raw, parsed } = await request({ image, mimeType: 'image/jpeg', sample, ledger: skipCovered ? ledger : undefined });
    if (!parsed) {
      $('answer').replaceChildren(para(raw || 'The model sent an empty reply.'));
      setStatus('The model replied in an unexpected format. Try again, or use a stronger model.');
      return true;
    }
    const nothingNew = !parsed.needs_retake && !parsed.questions.length && !parsed.spoken_text;
    if (nothingNew) { setStatus('Nothing new on this page.'); return true; }

    const spoken = parsed.spoken_text
      || (parsed.needs_retake ? 'The page is unclear. Please take the photo again.' : parsed.questions.map(q => q.answer).join('. '));
    render(parsed, spoken);
    if (!parsed.needs_retake && !sample) remember(parsed);
    setStatus(parsed.needs_retake ? 'Please retake the photo.' : parsed.page_id ? `Read: ${parsed.page_id}` : 'Done.');
    speak(spoken);
    return true;
  } catch (e) {
    setStatus(e instanceof TypeError ? 'Could not reach the app. Is the server still running?' : e.message);
    return false;
  } finally {
    busy = false;
    for (const id of ['btn-capture', 'btn-upload', 'btn-sample']) $(id).disabled = false;
  }
}

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  n.textContent = text;
  return n;
}
const VERDICT = { correct: ' ✓ Correct', partly: ' – Partly right', incorrect: ' ✗ Not quite' };
const para = text => el('p', '', text);

function render(page, spoken) {
  if (page.needs_retake || !page.questions.length) { $('answer').replaceChildren(para(spoken)); return; }
  $('answer').replaceChildren(...page.questions.map(q => {
    const box = el('div', 'q', '');
    box.append(el('div', 'text', [q.q_id, q.text].filter(Boolean).join('. ')), el('div', 'ans', q.answer));
    if (q.student_answer) box.append(el('div', `mark ${q.verdict}`, `You wrote: ${q.student_answer}${VERDICT[q.verdict] || ''}`));
    if (q.explanation) box.append(el('div', '', q.explanation));
    if (q.confidence !== null && q.confidence < 0.6) box.append(el('div', 'unsure', 'Not sure about this one. Check it yourself.'));
    return box;
  }));
  $('answer').scrollTop = 0;
}

async function readFile(blob, options) {
  let bitmap;
  try { bitmap = await createImageBitmap(blob); }
  catch { setStatus('That file could not be opened as a photo.'); return; }
  showCamera();
  shot.src = URL.createObjectURL(blob);
  shot.hidden = false;
  video.hidden = true;
  const image = toBase64(bitmap, bitmap.width, bitmap.height);
  bitmap.close();
  await read(image, options);
}

// ---- Live mode: reads a page once it is held still, and only if it is a new page ----
const live = { timer: null, previous: null, lastRead: null, turned: false, reads: 0 };

async function liveTick() {
  if (busy || document.hidden || !cameraOn()) return;
  const now = frameSignature();
  const still = live.previous && similarity(now, live.previous) > HELD_STILL;
  live.previous = now;
  if (live.lastRead && similarity(now, live.lastRead) < SAME_PAGE) live.turned = true;
  if (isSpeaking()) return; // never talk over the current answer
  if (live.lastRead && !live.turned) { setStatus('Live: turn to a new page when ready.'); return; }
  if (!still) { setStatus('Live: hold the page still…'); return; }
  if (live.reads >= LIVE_MAX_READS) { stopLive(`Live turned off after ${LIVE_MAX_READS} pages.`); return; }

  live.lastRead = now;
  live.turned = false;
  live.reads++;
  const ok = await read(toBase64(video, video.videoWidth, video.videoHeight), { skipCovered: true });
  if (!ok && live.timer) stopLive(`Live turned off. ${$('status').textContent}`); // don't repeat a failing request
}
async function startLive() {
  showCamera();
  if (!cameraOn() && !(await startCamera())) return;
  stopLive();
  Object.assign(live, { previous: null, lastRead: null, turned: false, reads: 0, timer: setInterval(liveTick, LIVE_EVERY_MS) });
  $('btn-live').textContent = 'Live: On';
  $('btn-live').setAttribute('aria-pressed', 'true');
  setStatus('Live: hold a page still in view.');
  keepAwake();
}
function stopLive(message) {
  clearInterval(live.timer);
  live.timer = null;
  $('btn-live').textContent = 'Live: Off';
  $('btn-live').setAttribute('aria-pressed', 'false');
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  if (message) setStatus(message);
}
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen') ?? null; } catch { /* optional */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && live.timer) keepAwake(); });

// ---- Buttons ----
$('btn-capture').addEventListener('click', async () => {
  unlockSpeech();
  if (!shot.hidden) { showCamera(); setStatus('Camera is back. Tap again to capture.'); if (cameraOn()) return; }
  if (!cameraOn()) { if (await startCamera()) setStatus('Camera ready. Tap again to capture.'); return; }
  if (!busy) await read(toBase64(video, video.videoWidth, video.videoHeight));
});
$('btn-upload').addEventListener('click', () => { unlockSpeech(); stopLive(); $('file').click(); });
$('file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file && !busy) await readFile(file);
});
$('btn-sample').addEventListener('click', async () => {
  unlockSpeech();
  stopLive();
  if (busy) return;
  try { await readFile(await (await fetch('/sample-page.png')).blob(), { sample: true }); }
  catch { setStatus('Could not load the sample page.'); }
});
$('btn-live').addEventListener('click', () => { unlockSpeech(); if (live.timer) stopLive('Live off.'); else startLive(); });
$('btn-repeat').addEventListener('click', () => { if (lastSpoken) speak(lastSpoken); else setStatus('Nothing to repeat yet.'); });
$('btn-stop').addEventListener('click', () => { synth?.cancel(); setStatus('Audio stopped.'); });
$('btn-clear').addEventListener('click', () => {
  ledger = { pages: {} };
  store.set(LEDGER_KEY, JSON.stringify(ledger));
  live.lastRead = null;
  setStatus('Forgot which pages were read.');
});

// ---- Start ----
fetch('/api/status').then(r => r.json()).then(s => {
  const demo = s.provider === 'demo';
  $('mode').classList.toggle('demo', demo);
  $('mode').textContent = demo
    ? 'Demo mode: tap Try sample. Add an API key to read real pages.'
    : `Photos are sent to ${s.label} (${s.model})`;
}).catch(() => {});
startCamera();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
