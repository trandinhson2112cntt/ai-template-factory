const ZERO_DECIMAL = new Set(["vnd", "jpy", "krw", "clp", "pyg", "ugx", "xof", "xaf"]);

/** Smallest unit (cents) -> "$19.99" / "120.000 ₫". */
export function formatMoney(amount: number, currency: string, locale?: string): string {
  const c = currency.toLowerCase();
  const major = ZERO_DECIMAL.has(c) ? amount : amount / 100;
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: c.toUpperCase() }).format(major);
  } catch {
    return `${major} ${c.toUpperCase()}`;
  }
}
