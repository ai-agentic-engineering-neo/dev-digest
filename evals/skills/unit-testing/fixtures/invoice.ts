export interface InvoiceLine {
  sku: string;
  unitPriceCents: number;
  quantity: number;
}

export interface InvoiceOptions {
  region: "UA" | "EU" | "US";
  coupon?: string;
}

export interface Invoice {
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
}

const TAX_BASIS_POINTS = { UA: 2000, EU: 2100, US: 0 } as const;
const COUPON_PERCENT: Record<string, number> = { WELCOME10: 10, VIP25: 25 };

export function buildInvoice(lines: InvoiceLine[], options: InvoiceOptions): Invoice {
  if (lines.length === 0) throw new Error("invoice needs at least one line");

  let subtotalCents = 0;
  for (const line of lines) {
    if (!Number.isInteger(line.quantity) || line.quantity <= 0) {
      throw new Error(`invalid quantity for ${line.sku}`);
    }
    if (line.unitPriceCents < 0) throw new Error(`invalid price for ${line.sku}`);
    let lineTotal = line.unitPriceCents * line.quantity;
    if (line.quantity >= 100) lineTotal = Math.round(lineTotal * 0.85);
    else if (line.quantity >= 10) lineTotal = Math.round(lineTotal * 0.95);
    subtotalCents += lineTotal;
  }

  let discountPercent = 0;
  if (options.coupon !== undefined) {
    const percent = COUPON_PERCENT[options.coupon];
    if (percent === undefined) throw new Error(`unknown coupon ${options.coupon}`);
    discountPercent = percent;
  }
  if (subtotalCents >= 50000 && discountPercent < 5) discountPercent = 5;

  const discountCents = Math.round((subtotalCents * discountPercent) / 100);
  const netCents = subtotalCents - discountCents;
  const shippingCents = netCents >= 10000 ? 0 : options.region === "UA" ? 800 : 1500;
  const taxCents = Math.round((netCents * TAX_BASIS_POINTS[options.region]) / 10000);

  return {
    subtotalCents,
    discountCents,
    shippingCents,
    taxCents,
    totalCents: netCents + shippingCents + taxCents,
  };
}
