import { readFileSync } from 'node:fs';
import { createStore } from './store.mjs';
// import { verifySignature } from './signature.mjs';
// import { priceOrder } from './pricing.mjs';

// Existing behaviour — GET /health must keep working.
// TODO: implement POST /webhooks/orders per task/TASK.md:
// signature check, validation, idempotency, atomic stock, pricing.

let defaultStore = null;
function getDefaultStore() {
  if (!defaultStore) {
    const seed = JSON.parse(
      readFileSync(new URL('../data/catalog.json', import.meta.url), 'utf8'),
    );
    defaultStore = createStore(seed);
  }
  return defaultStore;
}

function json(statusCode, obj) {
  return {
    statusCode,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(obj),
  };
}

export async function handler(event, deps = {}) {
  const method = (event?.httpMethod || '').toUpperCase();
  const path = event?.path || '';

  if (method === 'GET' && path === '/health') {
    return json(200, { status: 'ok' });
  }

  if (method === 'POST' && path === '/webhooks/orders') {
    // TODO: implement the signed, idempotent order webhook.
    // deps.store / deps.secret are injected by tests; fall back to
    // getDefaultStore() and process.env.WEBHOOK_SECRET.
    void getDefaultStore;
    return json(501, { error: 'not_implemented' });
  }

  return json(404, { error: 'not_found' });
}
