// TODO: price an order.
// `lines` is [{ sku, qty, priceCents }] (already merged and sorted).
// `coupon` is a string or undefined.
// Rules (integer cents):
//   subtotal = sum(priceCents * qty)
//   SAVE10 -> discount = min(floor(10% of subtotal), 2000); otherwise 0
//   shipping = 499, free when (subtotal - discount) >= 10000
//   tax = 8% of (subtotal - discount), rounded to nearest, half up
//   total = subtotal - discount + shipping + tax
// Return { subtotalCents, discountCents, shippingCents, taxCents, totalCents }.

export function priceOrder(lines, coupon) {
  // TODO: implement
  return {
    subtotalCents: 0,
    discountCents: 0,
    shippingCents: 0,
    taxCents: 0,
    totalCents: 0,
  };
}
