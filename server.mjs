import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const API_KEY = process.env.ANTHROPIC_API_KEY;
// Override with CLAUDE_MODEL if your account uses a different id.
const MODEL = process.env.CLAUDE_MODEL || 'claude-sonnet-4-5';

if (!API_KEY) {
  console.error('Set ANTHROPIC_API_KEY first.');
  process.exit(1);
}

const SYSTEM_PROMPT = `You are a private reading assistant. Each call includes exactly one photo of a page and a coverage ledger from earlier calls. Do not rely on memory beyond the ledger.

Tasks:
1. Identify the page number or title if visible.
2. Transcribe every question visible on the page.
3. Answer each question concisely and correctly.
4. If the image is blurry, cropped, unreadable, or contains no clear page, set needs_retake to true and do not guess.
5. spoken_text must be calm, plain language, no markdown, no bullet characters, suitable for slow text-to-speech. Skip any question already listed as covered in the ledger unless the user asked to repeat.

Return JSON only:
{
  "page_id": "string",
  "needs_retake": false,
  "questions": [
    { "q_id": "string", "text": "string", "answer": "string", "confidence": 0.0 }
  ],
  "spoken_text": "string"
}`;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(body);
}

async function readBody(req, limit = 20 * 1024 * 1024) {
  const chunks = []; let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > limit) throw new Error('body too large');
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function extractJson(s) {
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) return fence[1].trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a !== -1 && b > a) return s.slice(a, b + 1);
  return s;
}

async function analyze(req, res) {
  let payload;
  try { payload = JSON.parse(await readBody(req)); }
  catch (e) { return send(res, 400, JSON.stringify({ error: String(e.message || e) }), { 'Content-Type': 'application/json' }); }

  const { image, mimeType = 'image/jpeg', ledger = {}, mission = '' } = payload || {};
  if (!image) return send(res, 400, JSON.stringify({ error: 'missing image' }), { 'Content-Type': 'application/json' });

  const userText =
    (mission ? `Mission: ${mission}\n\n` : '') +
    `Coverage ledger from previous calls:\n${JSON.stringify(ledger)}\n\n` +
    `Analyze the attached page photo. Return JSON only.`;

  const body = {
    model: MODEL,
    max_tokens: 1500,
    system: SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mimeType, data: image } },
        { type: 'text', text: userText },
      ],
    }],
  };

  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
    });
    const j = await r.json();
    if (!r.ok) return send(res, r.status, JSON.stringify({ error: j.error || j }), { 'Content-Type': 'application/json' });

    const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    let parsed = null;
    try { parsed = JSON.parse(extractJson(text)); } catch {}
    send(res, 200, JSON.stringify({ raw: text, parsed }), { 'Content-Type': 'application/json' });
  } catch (e) {
    send(res, 502, JSON.stringify({ error: String(e.message || e) }), { 'Content-Type': 'application/json' });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api/analyze') return analyze(req, res);

  if (req.method === 'GET') {
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    p = path.normalize(p).replace(/^(\.\.[/\\])+/, '');
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'not found');
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
    return;
  }
  send(res, 405, 'method not allowed');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n  http://localhost:${PORT}\n  model: ${MODEL}\n`);
});