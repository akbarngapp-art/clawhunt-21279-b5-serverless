import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createStore } from './store.mjs';
import { verifySignature } from './signature.mjs';
import { priceOrder } from './pricing.mjs';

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

function header(headers, name) {
  if (!headers) return undefined;
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === name) return v;
  }
  return undefined;
}

export async function handler(event, deps = {}) {
  const method = (event?.httpMethod || '').toUpperCase();
  const path = event?.path || '';

  if (method === 'GET' && path === '/health') {
    return json(200, { status: 'ok' });
  }
  if (!(method === 'POST' && path === '/webhooks/orders')) {
    return json(404, { error: 'not_found' });
  }

  const store = deps.store || getDefaultStore();
  const secret = deps.secret ?? process.env.WEBHOOK_SECRET;

  const rawBody = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : event.body || '';

  if (!verifySignature(rawBody, header(event.headers, 'x-signature'), secret)) {
    return json(401, { error: 'invalid_signature' });
  }

  const idemKey = header(event.headers, 'x-idempotency-key');
  if (!idemKey || typeof idemKey !== 'string') {
    return json(400, { error: 'validation_error' });
  }

  const bodyHash = createHash('sha256').update(rawBody, 'utf8').digest('hex');
  const prior = store.getIdempotency(idemKey);
  if (prior) {
    if (prior.bodyHash !== bodyHash) {
      return json(409, { error: 'idempotency_conflict' });
    }
    const stored = JSON.parse(prior.body);
    return json(prior.statusCode, { ...stored, duplicate: true });
  }

  // From here on, every outcome is remembered under the idempotency key.
  const finish = (statusCode, obj) => {
    const res = json(statusCode, obj);
    store.saveIdempotency(idemKey, { bodyHash, statusCode, body: res.body });
    return res;
  };

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return finish(400, { error: 'validation_error' });
  }

  const validShape =
    payload &&
    typeof payload.orderId === 'string' && payload.orderId.length > 0 &&
    typeof payload.customerId === 'string' && payload.customerId.length > 0 &&
    Array.isArray(payload.items) && payload.items.length > 0 &&
    payload.items.every(
      (i) => i && typeof i.sku === 'string' && i.sku.length > 0 &&
        Number.isInteger(i.qty) && i.qty > 0,
    );
  if (!validShape) {
    return finish(400, { error: 'validation_error' });
  }

  const merged = new Map();
  for (const i of payload.items) {
    merged.set(i.sku, (merged.get(i.sku) || 0) + i.qty);
  }
  const skus = [...merged.keys()].sort();

  const lines = [];
  for (const sku of skus) {
    const product = store.getProduct(sku);
    if (!product) return finish(422, { error: 'unknown_sku', sku });
    lines.push({ sku, qty: merged.get(sku), priceCents: product.priceCents });
  }

  for (const line of lines) {
    if (store.getStock(line.sku) < line.qty) {
      return finish(409, { error: 'insufficient_stock', sku: line.sku });
    }
  }
  for (const line of lines) {
    store.decrementStock(line.sku, line.qty);
  }

  const priced = priceOrder(lines, payload.coupon);
  return finish(201, {
    orderId: payload.orderId,
    status: 'confirmed',
    items: lines.map(({ sku, qty }) => ({ sku, qty })),
    ...priced,
  });
}
