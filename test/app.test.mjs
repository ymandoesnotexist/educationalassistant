import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.mjs';
import { configFromEnv, parseReply, readPage } from '../src/providers.mjs';

const IMAGE = 'aGVsbG8=';
const REPLY = { page_id: 'p1', needs_retake: false, questions: [{ q_id: 1, text: 'Q', answer: 'A', explanation: 'E', confidence: 0.9 }], spoken_text: 'A.' };

async function listen(t, server) {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return server.address().port;
}
async function fakeService(t, status, body) {
  const seen = [];
  const port = await listen(t, http.createServer(async (req, res) => {
    let s = '';
    for await (const c of req) s += c;
    seen.push({ url: req.url, headers: req.headers, body: JSON.parse(s) });
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  }));
  return { url: `http://127.0.0.1:${port}`, seen };
}
function raw(port, { method = 'GET', path = '/', headers = {}, body } = {}) { // unlike fetch, sends the path and Host untouched
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      let s = '';
      res.on('data', c => { s += c; }).on('end', () => resolve({ status: res.statusCode, body: s }));
    });
    r.on('error', reject);
    r.end(body);
  });
}
const analyze = (port, payload, headers = {}) =>
  raw(port, { method: 'POST', path: '/api/analyze', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload) });

test('picks the provider from whichever key is set', () => {
  assert.equal(configFromEnv({}).provider, 'demo');
  assert.equal(configFromEnv({ ANTHROPIC_API_KEY: 'k' }).provider, 'anthropic');
  assert.equal(configFromEnv({ GEMINI_API_KEY: 'k' }).provider, 'gemini');
  assert.equal(configFromEnv({ GEMINI_API_KEY: ' k\n' }).apiKey, 'k');
  assert.equal(configFromEnv({ PROVIDER: 'ollama', ANTHROPIC_API_KEY: 'k' }).provider, 'ollama');
  assert.equal(configFromEnv({ ANTHROPIC_API_KEY: 'k', CLAUDE_MODEL: 'm' }).model, 'm');
  assert.throws(() => configFromEnv({ PROVIDER: 'gemini' }), /GEMINI_API_KEY/);
  assert.equal(configFromEnv({ GEMINI_API_KEY: 'k', EFFORT: 'high' }).effort, 'high');
  assert.throws(() => configFromEnv({ GEMINI_API_KEY: 'k', EFFORT: 'max' }), /EFFORT/);
  assert.throws(() => configFromEnv({ PROVIDER: 'nope' }), /Unknown PROVIDER/);
  assert.throws(() => configFromEnv({ PROVIDER: 'custom' }), /BASE_URL/);
});

test('reads JSON out of messy model replies', () => {
  const json = JSON.stringify(REPLY);
  for (const s of [json, '```json\n' + json + '\n```', `<think>{hmm}</think>Here: ${json} Done.`]) {
    assert.equal(parseReply(s).questions[0].q_id, '1');
  }
  assert.equal(parseReply('no json here'), null);
  assert.deepEqual(parseReply('{"spoken_text":"hi","questions":[null,{"confidence":7}]}').questions.map(q => q.confidence), [1]);
});

test('marks the student only when they wrote something', () => {
  const marks = qs => parseReply(JSON.stringify({ questions: qs })).questions.map(q => q.verdict);
  assert.deepEqual(marks([
    { student_answer: '7', verdict: 'correct' }, { student_answer: '', verdict: 'correct' }, { student_answer: '7', verdict: 'great' }, {},
  ]), ['correct', 'none', 'none', 'none']);
});

test('demo mode answers the sample and is honest about real photos', async t => {
  const port = await listen(t, createApp({ config: configFromEnv({}) }));
  const sample = JSON.parse((await analyze(port, { image: IMAGE, sample: true })).body);
  assert.deepEqual(sample.parsed.questions.map(q => q.verdict), ['correct', 'incorrect', 'none']);
  const real = JSON.parse((await analyze(port, { image: IMAGE })).body);
  assert.equal(real.parsed.questions.length, 0);
  assert.match(real.parsed.spoken_text, /not read/);
});

test('talks to Claude in its format', async t => {
  const up = await fakeService(t, 200, { content: [{ type: 'text', text: JSON.stringify(REPLY) }], stop_reason: 'end_turn' });
  const out = await readPage(configFromEnv({ ANTHROPIC_API_KEY: 'k', BASE_URL: up.url }), { image: IMAGE });
  assert.equal(out.parsed.page_id, 'p1');
  assert.equal(up.seen[0].url, '/messages');
  assert.equal(up.seen[0].headers['x-api-key'], 'k');
  assert.equal(up.seen[0].body.messages[0].content[0].source.data, IMAGE);
});

test('talks to OpenAI-compatible services in their format', async t => {
  const up = await fakeService(t, 200, { choices: [{ message: { content: JSON.stringify(REPLY) } }] });
  const out = await readPage(configFromEnv({ GEMINI_API_KEY: 'k', BASE_URL: up.url }), { image: IMAGE });
  assert.equal(out.parsed.page_id, 'p1');
  assert.equal(up.seen[0].url, '/chat/completions');
  assert.equal(up.seen[0].headers.authorization, 'Bearer k');
  assert.equal(up.seen[0].body.reasoning_effort, 'low');
  assert.equal(up.seen[0].body.messages[1].content[1].image_url.url, `data:image/jpeg;base64,${IMAGE}`);
});

test('turns service errors into plain messages', async t => {
  const up = await fakeService(t, 401, { error: { message: 'bad key' } });
  const port = await listen(t, createApp({ config: configFromEnv({ ANTHROPIC_API_KEY: 'k', BASE_URL: up.url }) }));
  const r = await analyze(port, { image: IMAGE });
  assert.equal(r.status, 502);
  assert.match(JSON.parse(r.body).error, /API key was rejected/);
});

test('only serves the public folder', async t => {
  const port = await listen(t, createApp({ config: configFromEnv({}) }));
  for (const path of ['/', '/app.js', '/frames.js', '/sw.js', '/manifest.webmanifest', '/icon.svg', '/icon-180.png', '/icon-512.png', '/sample-page.png']) {
    assert.equal((await raw(port, { path })).status, 200, path);
  }
  for (const path of ['/server.mjs', '/.env', '/.git/config', '/../server.mjs', '/%2e%2e/server.mjs', '/..%2fserver.mjs', '/%2e%2e%2f.env.example', '/%00', '/%']) {
    assert.ok([400, 404].includes((await raw(port, { path })).status), path);
  }
});

test('protects the API key from other sites and devices', async t => {
  const up = await fakeService(t, 200, { content: [{ type: 'text', text: JSON.stringify(REPLY) }] });
  const config = configFromEnv({ ANTHROPIC_API_KEY: 'k', BASE_URL: up.url });
  const open = await listen(t, createApp({ config }));
  assert.equal((await analyze(open, { image: IMAGE })).status, 200);
  assert.equal((await analyze(open, { image: IMAGE }, { host: 'evil.example' })).status, 403);
  assert.equal((await analyze(open, { image: IMAGE }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await analyze(open, { image: '<bad>' })).status, 400);
  assert.equal((await analyze(open, { image: IMAGE, mimeType: 'text/html' })).status, 400);

  const locked = await listen(t, createApp({ config, accessCode: 'secret é' }));
  assert.equal((await analyze(locked, { image: IMAGE })).status, 401);
  assert.equal((await analyze(locked, { image: IMAGE }, { 'x-access-code': 'wrong' })).status, 401);
  assert.equal((await analyze(locked, { image: IMAGE }, { host: 'my.example', 'x-access-code': encodeURIComponent('secret é') })).status, 200);
  assert.equal(up.seen.length, 2);
});
