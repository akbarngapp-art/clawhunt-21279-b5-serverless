# Serverless Feature Development — Signed, Idempotent Order Webhook

难度：中等 · 技术栈：Serverless 函数（AWS Lambda 风格 handler，Node.js ≥18，零外部依赖）

## 背景 / Background

A small store already runs one Lambda-style function. `GET /health` works and
must keep working (regression requirement). Your job is to add the missing
feature: `POST /webhooks/orders`, a signed order-ingestion webhook that
prices an order, reserves stock atomically, and is safe to retry.

一个小商店已有一个 Lambda 风格函数，`GET /health` 已可用且必须保持可用。
你的任务是补齐缺失功能：`POST /webhooks/orders` —— 一个带签名校验、
幂等、可安全重试的订单接入 webhook，负责计价并原子性预留库存。

## 入口约定 / Interface contract

- Entry point: `workspace/src/handler.mjs`, exporting
  `async function handler(event, deps = {})`.
- `event` is an API-Gateway-style object:
  `{ httpMethod, path, headers, body, isBase64Encoded }`.
  Header names may arrive in any case.
- `deps` is dependency injection used by tests and the verifier:
  - `deps.store` — a store from `src/store.mjs` (`createStore(seed)`).
    If omitted, build one from `data/catalog.json`.
  - `deps.secret` — webhook HMAC secret. If omitted, read
    `process.env.WEBHOOK_SECRET`.
- Every response is `{ statusCode, headers: { 'content-type': 'application/json' }, body }`
  where `body` is a JSON string.
- Implement the feature in `src/handler.mjs`, `src/signature.mjs`, and
  `src/pricing.mjs`. Do not change the store's public interface
  (`getProduct`, `getStock`, `decrementStock`, `getIdempotency`,
  `saveIdempotency`); other code depends on it.

## 功能要求 / Functional requirements

### 1. Health regression
`GET /health` → `200 { "status": "ok" }`. Any other method/path →
`404 { "error": "not_found" }`.

### 2. Signature verification
- Header `x-signature` is the lowercase hex HMAC-SHA256 of the **raw**
  request body (after base64 decoding when `isBase64Encoded` is true),
  keyed with the secret.
- Missing or incorrect signature → `401 { "error": "invalid_signature" }`,
  and no stock or idempotency state may change.
- Comparison must be constant-time for equal-length inputs.

### 3. Payload validation
Body JSON: `{ "orderId": string, "customerId": string,
"items": [{ "sku": string, "qty": positive integer }], "coupon"?: string }`

- Unparseable JSON, missing/empty `orderId`/`customerId`, missing/empty
  `items`, a non-string `sku`, or a `qty` that is not a positive integer →
  `400 { "error": "validation_error" }`.
- Duplicate `sku` lines are merged (quantities summed) before pricing and
  stock checks. Merged items in the success response are sorted by `sku`.
- A `sku` not in the store → `422 { "error": "unknown_sku", "sku": <sku> }`.

### 4. Idempotency
- Header `x-idempotency-key` is required for order creation; missing →
  `400 { "error": "validation_error" }`.
- First request with a key: process normally and remember the outcome
  (status + body) together with a hash of the raw body.
- Retry with the same key and the **same** raw body: return the stored
  status and body with `"duplicate": true` added, **without** decrementing
  stock again.
- Same key with a **different** raw body →
  `409 { "error": "idempotency_conflict" }`, no state change.

### 5. Stock reservation (atomic)
- If any merged line requests more than available stock →
  `409 { "error": "insufficient_stock", "sku": <first such sku, sorted order> }`
  and **no** line's stock is decremented (no partial reservation).

### 6. Pricing (all amounts integer cents)
- `subtotalCents` = Σ price × qty.
- Coupon `SAVE10`: `discountCents` = 10% of subtotal, rounded down,
  capped at 2000. Any other/absent coupon: discount 0 (unknown coupons are
  ignored, not an error).
- `shippingCents` = 499, free (0) when `subtotalCents - discountCents >= 10000`.
- `taxCents` = 8% of `(subtotalCents - discountCents)`, rounded to nearest
  cent (half up).
- `totalCents` = subtotal − discount + shipping + tax.
- Success → `201` with
  `{ orderId, status: "confirmed", items: [{sku, qty}...sorted],
     subtotalCents, discountCents, shippingCents, taxCents, totalCents }`
  and stock decremented exactly once per merged line.

## 约束 / Constraints
- No external dependencies; Node.js standard library only.
- No real credentials or production data anywhere; the catalog is synthetic.
- The function must stay stateless apart from the injected store
  (module-level caches of orders/stock are a defect — a fresh store must
  mean fresh state).

## 验收 / Acceptance
`verifier/verify.mjs <workspace-dir>` runs black-box scenarios against your
handler with randomized SKUs, prices, secrets, and order ids: health
regression, signature failures, validation, unknown SKU, atomic stock,
idempotent retry/conflict, pricing boundaries (coupon cap, free-shipping
threshold, tax rounding), base64 bodies, header-case insensitivity, and a
throughput sanity check. Incomplete or hard-coded implementations fail;
any implementation meeting this contract passes.
