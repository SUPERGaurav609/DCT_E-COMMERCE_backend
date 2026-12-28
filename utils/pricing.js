/**
 * Returns the selling price for a product (uses discountPrice when lower than price).
 */
function getEffectiveUnitPrice(product) {
  if (
    typeof product.discountPrice === 'number' &&
    product.discountPrice >= 0 &&
    product.discountPrice < product.price
  ) {
    return product.discountPrice;
  }
  return product.price;
}

/**
 * Formats populated cart/order items and computes subtotal, discount, and payable total.
 */
function summarizeLineItems(rawItems) {
  let totalItems = 0;
  let subtotal = 0;
  let totalAmount = 0;

  const items = [];

  for (const entry of rawItems) {
    const product = entry.product;
    if (!product) continue;

    const quantity = entry.quantity;
    const unitPrice = getEffectiveUnitPrice(product);
    const mrpTotal = product.price * quantity;
    const itemTotal = unitPrice * quantity;

    totalItems += quantity;
    subtotal += mrpTotal;
    totalAmount += itemTotal;

    items.push({
      product,
      quantity,
      unitPrice,
      itemTotal,
    });
  }

  return {
    items,
    totalItems,
    subtotal,
    totalDiscount: Math.max(0, subtotal - totalAmount),
    totalAmount,
  };
}

module.exports = {
  getEffectiveUnitPrice,
  summarizeLineItems,
};
