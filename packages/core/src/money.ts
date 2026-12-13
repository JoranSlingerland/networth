/**
 * Money is always stored and computed as integer cents. Never use floats for amounts.
 */
export type Cents = number & { readonly __brand: "Cents" };

export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Cents must be a safe integer, got ${value}`);
  }
  return value as Cents;
}

/** Parse a user-typed euro amount ("1.234,56", "1234.56", "-250") into cents. */
export function parseEuro(input: string): Cents {
  let s = input.trim().replace(/[€\s]/g, "");
  if (s === "") throw new SyntaxError("Empty amount");
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) {
    // Dutch notation: dots are thousands separators, comma is decimal.
    s = s.replace(/\./g, "").replace(",", ".");
  } else if (lastComma === -1 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    // "123.456" is Dutch thousands, not 123.456.
    s = s.replace(/\./g, "");
  } else {
    s = s.replace(/,/g, "");
  }
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) throw new SyntaxError(`Invalid amount: ${input}`);
  const negative = s.startsWith("-");
  const [whole = "0", frac = ""] = s.replace("-", "").split(".");
  const value = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return cents(negative ? -value : value);
}

const euroFormatter = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });

export function formatEuro(value: Cents): string {
  return euroFormatter.format(value / 100);
}

export function sumCents(values: readonly Cents[]): Cents {
  return cents(values.reduce<number>((acc, v) => acc + v, 0));
}
