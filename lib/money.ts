const amount = /^(?:₱|PHP)?\s*([1-9]\d{0,2}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?$/i;
// ₱100 million, the most that lib/extract.ts accepts.
const most = 10_000_000_000;

/** Turns typed pesos, such as "1,250.50", into centavos. Gives null for anything that is not an amount above zero. */
export function toCentavos(text: string) {
  const match = amount.exec(text.trim());
  if (!match) return null;
  // Whole numbers only: 1.15 * 100 is not 115 for a computer.
  const centavos = Number(match[1].replaceAll(",", "")) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return centavos > 0 && centavos <= most ? centavos : null;
}

const pesos = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

/** 125000 becomes "₱1,250.00". */
export const toPesos = (centavos: number) => pesos.format(centavos / 100);
