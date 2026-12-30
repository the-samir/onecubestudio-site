// node --test test/*.test.mjs
import {test} from 'node:test';
import assert from 'node:assert';
import worker from '../src/worker.js';

const env = {ASSETS: {fetch: async () => new Response('page')}};
const get = (path, init) => worker.fetch(new Request(`https://onecubestudio.com${path}`, init), env);

test('the login page can never be framed or cached', async () => {
  for (const path of ['/login/', '/login', '/login/login.js']) {
    const r = await get(path);
    assert.match(r.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
    assert.strictEqual(r.headers.get('Cache-Control'), 'no-store');
  }
});

test('the other pages only refuse frames', async () => {
  for (const path of ['/', '/account/', '/loginx']) {
    assert.strictEqual((await get(path)).headers.get('Content-Security-Policy'), "frame-ancestors 'none'");
  }
});

test("Apple's answer goes to the login page after the #, known fields only", async () => {
  const r = await get('/account/', {method: 'POST', body: new URLSearchParams({
    state: 'st', id_token: 'a.b.c', code: 'secret', user: '{}', x: '1'})});
  assert.strictEqual(r.status, 303);
  assert.strictEqual(r.headers.get('Location'), '/login/#apple=1&state=st&id_token=a.b.c');
});

test('an odd form still ends on the login page', async () => {
  const r = await get('/account/', {method: 'POST', body: 'x', headers: {'Content-Type': 'text/plain'}});
  assert.strictEqual(r.headers.get('Location'), '/login/#apple=1');
});

test('http and www go to the one https address, path and query kept', async () => {
  for (const from of ['http://onecubestudio.com', 'http://www.onecubestudio.com', 'https://www.onecubestudio.com']) {
    const r = await worker.fetch(new Request(`${from}/login/?client_id=heyo&state=a~b`), env);
    assert.strictEqual(r.status, 301);
    assert.strictEqual(r.headers.get('Location'), 'https://onecubestudio.com/login/?client_id=heyo&state=a~b');
  }
});

test('browsers remember https for this host only', async () => {
  for (const init of [undefined, {method: 'POST', body: new URLSearchParams({state: 'st'})}]) {
    assert.strictEqual((await get('/account/', init)).headers.get('Strict-Transport-Security'), 'max-age=86400');
  }
});

test("Firebase's pages pass through, without its year-long rule for every subdomain", async (t) => {
  let asked;
  t.mock.method(globalThis, 'fetch', async (r) => {
    asked = r.url;
    return new Response('handler', {headers: {
      'Strict-Transport-Security': 'max-age=31556926; includeSubDomains; preload', 'X-Kept': '1'}});
  });
  const r = await get('/__/auth/handler?a=1');
  assert.strictEqual(asked, 'https://onecube-2765c.firebaseapp.com/__/auth/handler?a=1');
  assert.strictEqual(await r.text(), 'handler');
  assert.strictEqual(r.headers.get('X-Kept'), '1');
  assert.strictEqual(r.headers.get('Strict-Transport-Security'), 'max-age=86400');
});

test('a local run stays on http', async () => {
  const r = await worker.fetch(new Request('http://localhost:8787/login/'), env);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.headers.get('Strict-Transport-Security'), null);
});
