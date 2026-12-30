// Provided module — do not change this public interface.
// In production this wraps DynamoDB; locally it is an in-memory store
// seeded with synthetic catalog data.

export function createStore(seed = []) {
  const products = new Map();
  for (const p of seed) {
    products.set(p.sku, { sku: p.sku, priceCents: p.priceCents, stock: p.stock });
  }
  const idempotency = new Map();

  return {
    getProduct(sku) {
      const p = products.get(sku);
      return p ? { sku: p.sku, priceCents: p.priceCents } : null;
    },
    getStock(sku) {
      const p = products.get(sku);
      return p ? p.stock : null;
    },
    decrementStock(sku, qty) {
      const p = products.get(sku);
      if (!p || p.stock < qty) return false;
      p.stock -= qty;
      return true;
    },
    getIdempotency(key) {
      const rec = idempotency.get(key);
      return rec ? { ...rec } : null;
    },
    saveIdempotency(key, record) {
      idempotency.set(key, { ...record });
    },
  };
}
