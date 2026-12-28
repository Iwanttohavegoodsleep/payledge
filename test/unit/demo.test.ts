import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { sameUse } from "@/lib/check";
import { demoPath, demoPictureUrl, demoReading, demoReceipts, demoSamples, isDemoSample, type DemoPicture } from "@/lib/demo";
import { demoPayments } from "@/lib/demo-store";
import { receiptExtractionSchema } from "@/lib/extract";
import { dayInZone, summarizeDay, type SummaryPayment } from "@/lib/receipt-summary";

const people = { owner: "bea", ana: "ana", leo: "leo" };
const pictures = Object.keys(demoReceipts) as DemoPicture[];

test("every made-up receipt has a picture, a valid stored answer and its own reference number", () => {
  for (const picture of pictures) {
    assert.ok(existsSync(`public${demoPictureUrl(demoPath("some-id", picture))}`), picture);
    assert.ok(receiptExtractionSchema.safeParse(demoReading(picture)).success, picture);
    const same = pictures.filter((other) =>
      sameUse(
        { provider: demoReceipts[picture].provider, reference: demoReceipts[picture].reference_number },
        { provider: demoReceipts[other].provider, reference: demoReceipts[other].reference_number },
      ),
    );
    assert.deepEqual(same, [picture]);
  }
});

test("a real store's photo is not a demo picture", () => {
  assert.equal(demoPictureUrl("0b0e1c6e-0000-4000-8000-000000000000/1.jpg"), null);
});

test("only the three samples can be scanned", () => {
  assert.equal(demoSamples.length, 3);
  assert.ok(isDemoSample("blurry"));
  for (const other of ["bread", "", "__proto__", null, {}]) assert.equal(isDemoSample(other), false);
});

test("a demo store starts with receipts of today and yesterday, never in the future, at any time of the day", () => {
  for (const now of ["2026-12-28T16:00:00.500Z", "2026-12-28T16:05:00Z", "2026-12-29T02:00:00Z", "2026-12-29T15:59:59Z"]) {
    const at = new Date(now);
    const payments = demoPayments(people, at);
    assert.equal(new Set(payments.map(({ image_path }) => image_path)).size, payments.length);
    const days = payments.map(({ captured_at }) => dayInZone(new Date(captured_at), "Asia/Manila"));
    assert.equal(days.filter((day) => day === "2026-12-29").length, 7, now);
    assert.equal(days.filter((day) => day === "2026-12-28").length, 4, now);
    assert.ok(payments.every(({ captured_at }) => Date.parse(captured_at) <= at.getTime()), now);
    // The one to scan again must be from today, because the page says so.
    const used = payments.find(({ image_path }) => image_path.endsWith("/groceries.jpg"));
    assert.equal(used?.status, "saved");
    assert.equal(dayInZone(new Date(used.captured_at), "Asia/Manila"), "2026-12-29");
  }
});

test("the receipt that was used twice counts once", () => {
  const today = demoPayments(people).slice(4) as SummaryPayment[];
  const { dayTotal, duplicates } = summarizeDay(today, {}, "Asia/Manila");
  assert.equal(dayTotal, 18500 + 9550 + 125000 + 6000 + 230000 + 34000);
  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].duplicate_of, today[0].id);
});
