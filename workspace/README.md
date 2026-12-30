# Starter workspace — Serverless order webhook

Node.js ≥18, zero dependencies. Nothing to install.

- `src/handler.mjs` — Lambda-style entry point; `GET /health` already works,
  `POST /webhooks/orders` is yours to implement (see `../task/TASK.md`).
- `src/store.mjs` — provided store (DynamoDB stand-in). Do not change its
  public interface.
- `src/signature.mjs`, `src/pricing.mjs` — stubs to implement.
- `data/catalog.json` — synthetic seed catalog for the default store.
- `examples/order-event.json` — example API-Gateway-style event.
- `test/smoke.test.mjs` — regression tests for existing behaviour:
  `npm test` (or `node --test test/*.test.mjs`).

Verify a finished implementation from the package root:
`node verifier/verify.mjs workspace`
