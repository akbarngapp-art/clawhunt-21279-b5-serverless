import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifySignature(rawBody, signatureHex, secret) {
  if (!secret || typeof signatureHex !== 'string' || signatureHex.length === 0) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest();
  let given;
  try {
    given = Buffer.from(signatureHex, 'hex');
  } catch {
    return false;
  }
  // Buffer.from ignores non-hex chars; require exact round-trip + length.
  if (given.length !== expected.length || given.toString('hex') !== signatureHex.toLowerCase()) {
    return false;
  }
  return timingSafeEqual(given, expected);
}
