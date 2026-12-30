export function priceOrder(lines, coupon) {
  const subtotalCents = lines.reduce((sum, l) => sum + l.priceCents * l.qty, 0);
  const discountCents =
    coupon === 'SAVE10' ? Math.min(Math.floor(subtotalCents * 0.1), 2000) : 0;
  const net = subtotalCents - discountCents;
  const shippingCents = net >= 10000 ? 0 : 499;
  const taxCents = Math.round(net * 0.08);
  const totalCents = net + shippingCents + taxCents;
  return { subtotalCents, discountCents, shippingCents, taxCents, totalCents };
}
