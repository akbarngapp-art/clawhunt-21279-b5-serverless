# B5 功能开发 · Serverless 函数 · 中等 — task package

One complete problem package: a signed, idempotent order-ingestion webhook
for a Lambda-style serverless function (Node.js ≥18, zero dependencies).

| Part | Path |
| --- | --- |
| Task statement (EN + 中文) | `task/TASK.md` |
| Initial workspace (health route works, webhook stubbed) | `workspace/` |
| Reference solution | `solution/` |
| Independent verifier | `verifier/verify.mjs` |
| Source & rights statement | `LICENSE-SOURCE.md` |

## Run it (no install step)

```sh
cd workspace && npm test                 # existing-behaviour regression
node verifier/verify.mjs workspace       # starter: webhook checks fail
cp -r workspace /tmp/solved && cp solution/src/*.mjs /tmp/solved/src/
node verifier/verify.mjs /tmp/solved     # reference: all checks pass
```

## Acceptance mapping

1. Complete task: statement, initial workspace (module relations, synthetic
   business data, store service stand-in), reference solution, verifier —
   all present above.
2. Environment starts independently and reproduces stably: Node ≥18 only,
   no dependencies, no network, no credentials; commands above run as-is.
3. Verifier independently designed: black-box scenarios over the public
   handler contract covering function + regression (health/404), correctness
   (signature, validation, atomic stock, idempotency, pricing boundaries),
   interaction details (base64 bodies, header casing) and a throughput
   sanity check.
4. Incomplete/test-gaming implementations fail, different correct
   implementations pass: SKUs, prices, secrets, and order ids are
   randomized per run and injected through the store/secret contract, so
   hard-coded answers cannot pass; assertions are on observable behaviour
   only, not on implementation structure.
5. Source and rights: see `LICENSE-SOURCE.md` (original work, synthetic
   data, MIT-style grant covering training/evaluation and rewriting).
