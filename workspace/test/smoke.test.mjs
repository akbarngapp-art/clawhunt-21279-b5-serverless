import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../src/handler.mjs';
import { createStore } from '../src/store.mjs';

test('health regression', async () => {
  const res = await handler(
    { httpMethod: 'GET', path: '/health', headers: {}, body: '' },
    { store: createStore([]), secret: 'test-secret' },
  );
  assert.equal(res.statusCode, 200);
  assert.equal(JSON.parse(res.body).status, 'ok');
});

test('unknown route is 404', async () => {
  const res = await handler(
    { httpMethod: 'GET', path: '/nope', headers: {}, body: '' },
    { store: createStore([]), secret: 'test-secret' },
  );
  assert.equal(res.statusCode, 404);
});
