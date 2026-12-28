import assert from "node:assert/strict";
import { test } from "node:test";
import { toCentavos, toPesos } from "@/lib/money";

test("typed pesos become whole centavos", () => {
  for (const [text, centavos] of [
    ["70", 7000], ["₱70", 7000], ["₱70.50", 7050], ["70.5", 7050], ["₱1,250.00", 125000], ["1250", 125000],
    [" PHP 1,250.00 ", 125000], ["0.01", 1], ["1.15", 115], ["19.99", 1999], ["1,234,567.89", 123456789],
    ["100,000,000.00", 10_000_000_000],
  ] as const) assert.equal(toCentavos(text), centavos, text);
});

test("anything that is not an amount above zero is refused", () => {
  for (const text of ["", " ", "₱", "0", "0.00", "-70", "₱-70", "70.505", "70.000", "1,25", "1,2500", "0,070", "12,50.00", "1.250,00",
    "70.", ".50", "1e3", "0x10", "NaN", "Infinity", "70 pesos", "$70", "7 0", "100,000,000.01", "9".repeat(400)]) {
    assert.equal(toCentavos(text), null, text);
  }
});

test("centavos are shown as pesos, and can be typed back", () => {
  for (const [centavos, text] of [[7000, "₱70.00"], [7050, "₱70.50"], [125000, "₱1,250.00"], [1, "₱0.01"]] as const) {
    assert.equal(toPesos(centavos), text);
    assert.equal(toCentavos(text), centavos);
  }
});
