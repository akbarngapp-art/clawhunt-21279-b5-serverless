// TODO: verify the webhook signature.
// Expected: `signatureHex` is the lowercase hex HMAC-SHA256 of `rawBody`
// keyed with `secret`. Return true only for an exact match.
// Use a constant-time comparison for equal-length inputs.

export function verifySignature(rawBody, signatureHex, secret) {
  // TODO: implement
  return false;
}
