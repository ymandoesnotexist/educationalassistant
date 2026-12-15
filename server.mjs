import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { configFromEnv, readPage, ProviderError } from './src/providers.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(HERE, 'public'); // the only folder the browser can see
const MAX_BODY = 12 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
};

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function sendJson(res, status, value) {
  res.writeHead(status, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function readJson(req) {
  // Requiring JSON also stops other websites from posting here: browsers must ask first, and we never agree.
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'Send application/json.');
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > MAX_BODY) throw new HttpError(413, 'That photo is too large.');
    chunks.push(c);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { /* handled below */ }
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid JSON.');
  return body;
}

const digest = s => createHash('sha256').update(String(s)).digest();

function checkAccess(req, config, accessCode) {
  if (accessCode) {
    // The page URI-encodes the code, because headers can't carry every character.
    if (!timingSafeEqual(digest(req.headers['x-access-code'] || ''), digest(encodeURIComponent(accessCode)))) throw new HttpError(401, 'Access code needed.');
    return;
  }
  if (config.provider === 'demo') return; // nothing to protect
  // No code set: only answer pages opened on this computer, not a tunnel or a hostile domain pointed at 127.0.0.1.
  const host = (req.headers.host || '').replace(/:\d+$/, '').toLowerCase();
  if (!LOOPBACK.has(host)) throw new HttpError(403, 'Set ACCESS_CODE in .env to use the app from this address.');
}

async function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { throw new HttpError(400, 'Bad address.'); }
  const file = path.resolve(PUBLIC, '.' + (rel === '/' ? '/index.html' : rel));
  if (rel.includes('\0') || !file.startsWith(PUBLIC + path.sep)) throw new HttpError(404, 'Not found.');
  let data;
  try { data = await readFile(file); } catch { throw new HttpError(404, 'Not found.'); }
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

/** Build the server without starting it, so tests (or your own app) can use it. */
export function createApp({ config, accessCode = '' }) {
  return http.createServer(async (req, res) => {
    try {
      const { pathname } = new URL(req.url, 'http://localhost');

      if (pathname === '/api/status' && req.method === 'GET') {
        return sendJson(res, 200, { provider: config.provider, label: config.label, model: config.model, needsCode: Boolean(accessCode) });
      }
      if (pathname === '/api/analyze' && req.method === 'POST') {
        checkAccess(req, config, accessCode);
        const { image, mimeType = 'image/jpeg', ledger, sample } = await readJson(req);
        if (typeof image !== 'string' || !image || !/^[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new HttpError(400, 'Missing or invalid photo.');
        if (!IMAGE_TYPES.has(mimeType)) throw new HttpError(400, 'Use a JPEG, PNG or WebP photo.');
        return sendJson(res, 200, await readPage(config, { image, mimeType, ledger, sample: sample === true }));
      }
      if (pathname.startsWith('/api/')) throw new HttpError(404, 'Not found.');
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed.');
      await serveStatic(req, res, pathname);
    } catch (e) {
      const known = e instanceof HttpError || e instanceof ProviderError;
      if (!known) console.error(e);
      if (res.headersSent) return res.end();
      sendJson(res, e instanceof HttpError ? e.status : e instanceof ProviderError ? 502 : 500,
        { error: known ? e.message : 'Something went wrong. See the terminal.' });
    }
  });
}

function main() {
  try { process.loadEnvFile(path.join(HERE, '.env')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

  let config;
  try { config = configFromEnv(); } catch (e) { console.error(e.message); process.exit(1); }

  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || '127.0.0.1';
  let accessCode = process.env.ACCESS_CODE || '';
  if (!accessCode && !LOOPBACK.has(host) && config.provider !== 'demo') accessCode = randomBytes(6).toString('hex');

  const server = createApp({ config, accessCode });
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Set PORT to another number.` : e.message);
    process.exit(1);
  });
  server.listen(port, host, () => {
    console.log(`\n  Page Reader: http://localhost:${port}`);
    console.log(`  Using:       ${config.label}${config.model ? ` (${config.model})` : ''}`);
    if (accessCode) console.log(`  Access code: ${process.env.ACCESS_CODE ? '(from ACCESS_CODE)' : accessCode}`);
    if (config.provider === 'demo') console.log('\n  No API key found, so this is demo mode. See .env.example to connect a real model.');
    console.log('');
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
