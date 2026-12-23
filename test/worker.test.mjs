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
