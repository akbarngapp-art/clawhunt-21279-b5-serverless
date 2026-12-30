#!/usr/bin/env node
// Black-box verifier for the Serverless order-webhook task.
// Usage: node verifier/verify.mjs [workspace-dir]   (default: ../workspace)
// Randomized SKUs/prices/secrets/order ids defeat hard-coded answers.
// Exit 0 = all checks pass, 1 = at least one failure.
import { createHmac, randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const ws = resolve(process.argv[2] || new URL('../workspace', import.meta.url).pathname);
const { handler } = await import(pathToFileURL(`${ws}/src/handler.mjs`).href);
const { createStore } = await import(pathToFileURL(`${ws}/src/store.mjs`).href);

const rnd = (n) => randomBytes(n).toString('hex');
const secret = `whsec_${rnd(12)}`;
let passed = 0, failed = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`ok   ${name}`); }
  else { failed++; failures.push(name); console.log(`FAIL ${name} ${detail}`); }
}
const sign = (raw, key = secret) =>
  createHmac('sha256', key).update(raw, 'utf8').digest('hex');

function makeEvent(raw, { key = `idem_${rnd(6)}`, sig, headers = {}, base64 = false } = {}) {
  return {
    httpMethod: 'POST', path: '/webhooks/orders',
    headers: {
      'x-signature': sig !== undefined ? sig : sign(raw),
      ...(key ? { 'x-idempotency-key': key } : {}),
      ...headers,
    },
    body: base64 ? Buffer.from(raw, 'utf8').toString('base64') : raw,
    isBase64Encoded: base64,
  };
}
const body = (res) => { try { return JSON.parse(res.body); } catch { return {}; } };

// Fresh randomized catalog per scenario group.
function freshStore() {
  const a = `SKU-${rnd(3).toUpperCase()}`, b = `SKU-${rnd(3).toUpperCase()}`;
  const store = createStore([
    { sku: a, priceCents: 1000 + Math.floor(Math.random() * 4000), stock: 10 },
    { sku: b, priceCents: 500 + Math.floor(Math.random() * 2000), stock: 3 },
  ]);
  return { store, a, b };
}
const price = (store, sku) => store.getProduct(sku).priceCents;
function expectedPricing(subtotal, coupon) {
  const discountCents = coupon === 'SAVE10' ? Math.min(Math.floor(subtotal * 0.1), 2000) : 0;
  const net = subtotal - discountCents;
  const shippingCents = net >= 10000 ? 0 : 499;
  const taxCents = Math.round(net * 0.08);
  return { subtotalCents: subtotal, discountCents, shippingCents, taxCents,
           totalCents: net + shippingCents + taxCents };
}

// 1. Health regression + 404
{
  const { store } = freshStore();
  const h = await handler({ httpMethod: 'GET', path: '/health', headers: {}, body: '' }, { store, secret });
  check('health 200 ok', h.statusCode === 200 && body(h).status === 'ok');
  const nf = await handler({ httpMethod: 'DELETE', path: '/nope', headers: {}, body: '' }, { store, secret });
  check('unknown route 404', nf.statusCode === 404 && body(nf).error === 'not_found');
}

// 2. Happy path, merged duplicate lines, sorted items, exact pricing, stock
{
  const { store, a, b } = freshStore();
  const orderId = `ord_${rnd(6)}`;
  const raw = JSON.stringify({ orderId, customerId: 'cust_1', coupon: 'SAVE10',
    items: [{ sku: b, qty: 1 }, { sku: a, qty: 2 }, { sku: a, qty: 1 }] });
  const res = await handler(makeEvent(raw), { store, secret });
  const out = body(res);
  const subtotal = price(store, a) * 3 + price(store, b) * 1;
  const exp = expectedPricing(subtotal, 'SAVE10');
  check('happy 201 confirmed', res.statusCode === 201 && out.status === 'confirmed' && out.orderId === orderId, res.body);
  check('items merged+sorted', JSON.stringify(out.items) ===
    JSON.stringify([{ sku: a, qty: 3 }, { sku: b, qty: 1 }].sort((x, y) => x.sku < y.sku ? -1 : 1)), res.body);
  check('pricing exact', ['subtotalCents','discountCents','shippingCents','taxCents','totalCents']
    .every((k) => out[k] === exp[k]), `${res.body} vs ${JSON.stringify(exp)}`);
  check('stock decremented once', store.getStock(a) === 7 && store.getStock(b) === 2);
}

// 3. Signature failures change nothing
{
  const { store, a } = freshStore();
  const raw = JSON.stringify({ orderId: 'o1', customerId: 'c1', items: [{ sku: a, qty: 1 }] });
  for (const [name, ev] of [
    ['bad signature 401', makeEvent(raw, { sig: sign(raw, 'wrong-secret') })],
    ['missing signature 401', makeEvent(raw, { sig: '' })],
    ['tampered body 401', makeEvent(raw.replace('o1', 'o2'), { sig: sign(raw) })],
  ]) {
    const res = await handler(ev, { store, secret });
    check(name, res.statusCode === 401 && body(res).error === 'invalid_signature', res.body);
  }
  check('no stock change on 401', store.getStock(a) === 10);
}

// 4. Validation + unknown SKU + missing idempotency key
{
  const { store, a } = freshStore();
  const cases = [
    ['invalid JSON 400', '{not json', 400, 'validation_error'],
    ['missing orderId 400', JSON.stringify({ customerId: 'c', items: [{ sku: a, qty: 1 }] }), 400, 'validation_error'],
    ['empty items 400', JSON.stringify({ orderId: 'o', customerId: 'c', items: [] }), 400, 'validation_error'],
    ['qty zero 400', JSON.stringify({ orderId: 'o', customerId: 'c', items: [{ sku: a, qty: 0 }] }), 400, 'validation_error'],
    ['qty fractional 400', JSON.stringify({ orderId: 'o', customerId: 'c', items: [{ sku: a, qty: 1.5 }] }), 400, 'validation_error'],
    ['unknown sku 422', JSON.stringify({ orderId: 'o', customerId: 'c', items: [{ sku: `NOPE-${rnd(3)}`, qty: 1 }] }), 422, 'unknown_sku'],
  ];
  for (const [name, raw, code, err] of cases) {
    const res = await handler(makeEvent(raw), { store, secret });
    check(name, res.statusCode === code && body(res).error === err, res.body);
  }
  const raw = JSON.stringify({ orderId: 'o', customerId: 'c', items: [{ sku: a, qty: 1 }] });
  const res = await handler(makeEvent(raw, { key: null }), { store, secret });
  check('missing idempotency key 400', res.statusCode === 400, res.body);
  check('no stock change on validation errors', store.getStock(a) === 10);
}

// 5. Atomic insufficient stock (no partial decrement)
{
  const { store, a, b } = freshStore();
  const raw = JSON.stringify({ orderId: 'o', customerId: 'c',
    items: [{ sku: a, qty: 2 }, { sku: b, qty: 99 }] });
  const res = await handler(makeEvent(raw), { store, secret });
  check('insufficient stock 409', res.statusCode === 409 && body(res).error === 'insufficient_stock' && body(res).sku === b, res.body);
  check('atomic: other line untouched', store.getStock(a) === 10 && store.getStock(b) === 3);
}

// 6. Idempotent retry + conflict
{
  const { store, a } = freshStore();
  const key = `idem_${rnd(6)}`;
  const raw = JSON.stringify({ orderId: `ord_${rnd(4)}`, customerId: 'c', items: [{ sku: a, qty: 2 }] });
  const first = await handler(makeEvent(raw, { key }), { store, secret });
  const retry = await handler(makeEvent(raw, { key }), { store, secret });
  check('first 201', first.statusCode === 201, first.body);
  check('retry duplicate:true same totals', retry.statusCode === 201 &&
    body(retry).duplicate === true && body(retry).totalCents === body(first).totalCents, retry.body);
  check('retry does not re-decrement', store.getStock(a) === 8);
  const other = JSON.stringify({ orderId: 'different', customerId: 'c', items: [{ sku: a, qty: 1 }] });
  const conflict = await handler(makeEvent(other, { key }), { store, secret });
  check('same key different body 409', conflict.statusCode === 409 &&
    body(conflict).error === 'idempotency_conflict', conflict.body);
  check('conflict changes nothing', store.getStock(a) === 8);
}

// 7. Pricing boundaries: coupon cap, free shipping, tax rounding, unknown coupon
{
  const sku = `SKU-${rnd(3).toUpperCase()}`;
  const store = createStore([{ sku, priceCents: 30000, stock: 5 }]);
  const raw = JSON.stringify({ orderId: 'big', customerId: 'c', coupon: 'SAVE10', items: [{ sku, qty: 1 }] });
  const out = body(await handler(makeEvent(raw), { store, secret }));
  check('coupon capped at 2000', out.discountCents === 2000, JSON.stringify(out));
  check('free shipping >=10000 net', out.shippingCents === 0, JSON.stringify(out));
  check('tax 8% of net', out.taxCents === Math.round(28000 * 0.08), JSON.stringify(out));

  const sku2 = `SKU-${rnd(3).toUpperCase()}`;
  const store2 = createStore([{ sku: sku2, priceCents: 1063, stock: 5 }]); // tax 85.04 -> 85
  const raw2 = JSON.stringify({ orderId: 's', customerId: 'c', coupon: 'BOGUS', items: [{ sku: sku2, qty: 1 }] });
  const out2 = body(await handler(makeEvent(raw2), { store: store2, secret }));
  check('unknown coupon ignored, shipping charged, tax rounded',
    out2.discountCents === 0 && out2.shippingCents === 499 && out2.taxCents === 85 &&
    out2.totalCents === 1063 + 499 + 85, JSON.stringify(out2));
}

// 8. Base64 body + header case insensitivity
{
  const { store, a } = freshStore();
  const raw = JSON.stringify({ orderId: 'b64', customerId: 'c', items: [{ sku: a, qty: 1 }] });
  const ev = makeEvent(raw, { base64: true });
  ev.headers = { 'X-SIGNATURE': sign(raw), 'X-Idempotency-Key': `idem_${rnd(6)}` };
  const res = await handler(ev, { store, secret });
  check('base64 + mixed-case headers 201', res.statusCode === 201, res.body);
}

// 9. Fresh store = fresh state (no module-level order/stock cache)
{
  const { store, a } = freshStore();
  const raw = JSON.stringify({ orderId: 'fresh', customerId: 'c', items: [{ sku: a, qty: 10 }] });
  const key = `idem_${rnd(6)}`;
  const r1 = await handler(makeEvent(raw, { key }), { store, secret });
  const store2 = createStore([{ sku: a, priceCents: price(store, a), stock: 10 }]);
  const r2 = await handler(makeEvent(raw, { key }), { store: store2, secret });
  check('fresh store not treated as duplicate', r1.statusCode === 201 &&
    r2.statusCode === 201 && body(r2).duplicate !== true, r2.body);
}

// 10. Throughput sanity: 100 distinct orders well under 2s
{
  const sku = `SKU-${rnd(3).toUpperCase()}`;
  const store = createStore([{ sku, priceCents: 999, stock: 1000 }]);
  const t0 = Date.now();
  let okCount = 0;
  for (let i = 0; i < 100; i++) {
    const raw = JSON.stringify({ orderId: `bulk_${i}_${rnd(3)}`, customerId: 'c', items: [{ sku, qty: 1 }] });
    const res = await handler(makeEvent(raw), { store, secret });
    if (res.statusCode === 201) okCount++;
  }
  const ms = Date.now() - t0;
  check(`100 orders ok in ${ms}ms (<2000)`, okCount === 100 && ms < 2000);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) { console.log('failed:', failures.join('; ')); process.exit(1); }
