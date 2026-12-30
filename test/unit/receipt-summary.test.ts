import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidDay, shiftDay } from "@/lib/calendar";
import {
  dayBoundsUtc,
  dayInZone,
  hourInZone,
  normalizeReferenceKey,
  receiptLabels,
  summarizeDay,
  type SummaryPayment,
} from "@/lib/receipt-summary";

test("normalizeReferenceKey strips spaces, dashes and punctuation and uppercases", () => {
  assert.equal(normalizeReferenceKey("9018-4421 0093"), "901844210093");
  assert.equal(normalizeReferenceKey(" ab-12/34 "), "AB1234");
  assert.equal(normalizeReferenceKey("   ---   "), "");
});

test("midnight receipts land on the right calendar day in the store's time zone", () => {
  // 2026-12-27 16:05 UTC is 2026-12-28 00:05 in Asia/Manila (+08:00), still Dec 27 in UTC.
  const justAfterManilaMidnight = new Date("2026-12-27T16:05:00.000Z");
  assert.equal(dayInZone(justAfterManilaMidnight, "Asia/Manila"), "2026-12-28");
  assert.equal(dayInZone(justAfterManilaMidnight, "UTC"), "2026-12-27");

  const bounds = dayBoundsUtc("2026-12-28", "Asia/Manila");
  assert.equal(bounds.start, "2026-12-27T16:00:00.000Z");
  assert.equal(bounds.end, "2026-12-28T16:00:00.000Z");
  assert.equal(hourInZone("2026-12-27T16:05:00.000Z", "Asia/Manila"), 0);
  assert.equal(hourInZone("2026-12-28T05:30:00.000Z", "Asia/Manila"), 13);
});

test("a day starts when its date does, also where the clock skips midnight", () => {
  // Cairo goes from 11:59 PM on April 23 to 1:00 AM on April 24, 2026.
  assert.deepEqual(dayBoundsUtc("2026-04-23", "Africa/Cairo"), { start: "2026-04-22T22:00:00.000Z", end: "2026-04-23T22:00:00.000Z" });
  assert.deepEqual(dayBoundsUtc("2026-04-24", "Africa/Cairo"), { start: "2026-04-23T22:00:00.000Z", end: "2026-04-24T21:00:00.000Z" });
  for (const zone of ["Asia/Manila", "Pacific/Kiritimati", "Pacific/Niue", "Asia/Kathmandu", "America/New_York", "Asia/Beirut"]) {
    for (let day = "2026-01-01"; day < "2027-01-01"; day = shiftDay(day, 1)) {
      const { start, end } = dayBoundsUtc(day, zone);
      assert.equal(dayInZone(new Date(start), zone), day);
      assert.equal(dayInZone(new Date(Date.parse(start) - 1), zone), shiftDay(day, -1));
      assert.equal(dayInZone(new Date(Date.parse(end) - 1), zone), day);
    }
  }
});

test("a long day has at most 8 labels, and names that differ only in capitals are one total", () => {
  const at = (hour: number, provider_name = "BPI"): SummaryPayment => ({
    id: String(hour), status: "saved", amount_centavos: 100, provider: "bank", provider_name, reference_number: "x",
    captured_at: new Date(Date.UTC(2026, 11, 28, hour)).toISOString(), arrived_at: null, created_by: "ana", duplicate_of: null, ai_result: null,
  });
  const summary = summarizeDay([at(0), at(23, "bpi ")], {}, "UTC");
  assert.deepEqual(summary.byProvider.map(({ label, total }) => [label, total]), [["BPI", 200]]);
  assert.deepEqual(summary.byHour.map(({ label }) => label).filter(Boolean), ["12 AM", "3", "6", "9", "12 PM", "3", "6", "9"]);
  assert.equal(summary.byHour[17].name, "5 PM");
  const short = summarizeDay([at(9), at(14)], {}, "UTC");
  assert.deepEqual(short.byHour.map(({ label }) => label), ["9 AM", "10", "11", "12 PM", "1", "2"]);
  const evening = summarizeDay([at(7), at(20)], {}, "UTC");
  assert.deepEqual(evening.byHour.map(({ label }) => label).filter(Boolean), ["7 AM", "9", "11", "1 PM", "3", "5", "7"]);
});

test("isValidDay and shiftDay handle calendar edges", () => {
  assert.equal(isValidDay("2026-12-28"), true);
  assert.equal(isValidDay("2026-02-30"), false);
  assert.equal(isValidDay("not-a-day"), false);
  for (const old of ["0000-01-01", "0100-01-01", "1999-12-31"]) assert.equal(isValidDay(old), false);
  assert.equal(shiftDay("2026-01-01", -1), "2025-12-31");
  assert.equal(shiftDay("2026-12-31", 1), "2027-01-01");
});

test("summarizeDay counts only saved entries and groups by provider name, cashier, and hour", () => {
  const baseAi = {
    is_receipt: true,
    amount_centavos: 48000,
    reference_number: "9018 4421 0093",
    provider: "gcash",
    provider_name: "GCash",
    paid_at: null,
    unreadable_reasons: [],
  };
  const payments: SummaryPayment[] = [
    {
      id: "1",
      status: "saved",
      amount_centavos: 48000,
      provider: "gcash",
      provider_name: null,
      reference_number: "9018 4421 0093",
      captured_at: "2026-12-28T01:15:00.000Z", // 9:15 AM Manila
      arrived_at: "2026-12-28T01:20:00.000Z",
      created_by: "ana",
      duplicate_of: null,
      ai_result: baseAi,
    },
    {
      id: "2",
      status: "saved",
      amount_centavos: 150000,
      provider: "bank",
      provider_name: "BPI",
      reference_number: "BPI-001",
      captured_at: "2026-12-28T05:40:00.000Z", // 1:40 PM Manila
      arrived_at: null,
      created_by: "leo",
      duplicate_of: null,
      ai_result: null,
    },
    {
      id: "3",
      status: "duplicate",
      amount_centavos: 48000,
      provider: "gcash",
      provider_name: null,
      reference_number: "9018-4421-0093",
      captured_at: "2026-12-28T02:00:00.000Z",
      arrived_at: null,
      created_by: "leo",
      duplicate_of: "1",
      ai_result: baseAi,
    },
    {
      id: "4",
      status: "draft",
      amount_centavos: 99900,
      provider: "maya",
      provider_name: null,
      reference_number: "DRAFT-1",
      captured_at: "2026-12-28T03:00:00.000Z",
      arrived_at: null,
      created_by: "ana",
      duplicate_of: null,
      ai_result: null,
    },
    {
      id: "5",
      status: "removed",
      amount_centavos: 77700,
      provider: "maya",
      provider_name: null,
      reference_number: "REM-1",
      captured_at: "2026-12-28T03:30:00.000Z",
      arrived_at: null,
      created_by: "ana",
      duplicate_of: null,
      ai_result: null,
    },
  ];

  const summary = summarizeDay(payments, { ana: "Ana", leo: "Leo" }, "Asia/Manila");
  assert.equal(summary.dayTotal, 198000);
  assert.equal(summary.arrivedTotal, 48000);
  assert.equal(summary.saved.length, 2);
  assert.equal(summary.duplicates.length, 1);
  assert.deepEqual(
    summary.byProvider.map((p) => [p.label, p.total, p.arrived]),
    [
      ["BPI", 150000, 0],
      ["GCash", 48000, 48000],
    ],
  );
  assert.deepEqual(
    summary.byCashier.map((c) => [c.name, c.total]),
    [
      ["Leo", 150000],
      ["Ana", 48000],
    ],
  );
  assert.equal(summary.byHour[0].hour, 9);
  assert.deepEqual(summary.byHour.map(({ parts }) => parts), [
    [{ provider: "gcash", total: 48000 }], [], [], [], [{ provider: "bank", total: 150000 }],
  ]);
  assert.equal(summary.byHour[summary.byHour.length - 1].hour, 13);
});

test("receiptLabels distinguishes untouched, edited, and typed by hand", () => {
  const ai = {
    is_receipt: true,
    amount_centavos: 48000,
    reference_number: "9018 4421 0093",
    provider: "gcash",
    provider_name: "GCash",
    paid_at: null,
    unreadable_reasons: [],
  };
  assert.deepEqual(
    receiptLabels({ amount_centavos: 48000, reference_number: "9018-4421-0093", provider: "gcash", provider_name: null, ai_result: ai }),
    { edited: false, typedByHand: false },
  );
  assert.deepEqual(
    receiptLabels({ amount_centavos: 48500, reference_number: "9018 4421 0093", provider: "gcash", provider_name: null, ai_result: ai }),
    { edited: true, typedByHand: false },
  );
  assert.deepEqual(
    receiptLabels({ amount_centavos: 48000, reference_number: "9018 4421 0093", provider: "gcash", provider_name: null, ai_result: null }),
    { edited: false, typedByHand: true },
  );
  assert.deepEqual(
    receiptLabels({
      amount_centavos: 48000,
      reference_number: "9018 4421 0093",
      provider: "gcash",
      provider_name: null,
      ai_result: { is_receipt: false, amount_centavos: null, reference_number: null, provider: null, provider_name: null },
    }),
    { edited: false, typedByHand: true },
  );
  // The same rule as on the check screen: one missing value is enough.
  for (const missing of [{ amount_centavos: null }, { reference_number: null }]) {
    assert.deepEqual(
      receiptLabels({ amount_centavos: 48000, reference_number: "9018 4421 0093", provider: "gcash", provider_name: null, ai_result: { ...ai, ...missing } }),
      { edited: false, typedByHand: true },
    );
  }
  const saved = { amount_centavos: 48000, reference_number: "9018 4421 0093", provider_name: null, ai_result: ai };
  assert.equal(receiptLabels({ ...saved, provider: "maya" }).edited, true);
  const bank = { ...saved, provider: "bank" as const, ai_result: { ...ai, provider: "bank", provider_name: "BPI" } };
  assert.equal(receiptLabels({ ...bank, provider_name: " bpi" }).edited, false);
  assert.equal(receiptLabels({ ...bank, provider_name: "BDO" }).edited, true);
});
