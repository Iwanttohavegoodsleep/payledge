import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { ExtractError, extractReceipt } from "@/lib/extract";
import {
  createGeminiStandIn,
  type ReceiptModelCaller,
} from "@/lib/gemini-stand-in";

const SAMPLE_IMAGE = {
  image: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  mimeType: "image/jpeg",
};

test("stand-in good scenario returns a valid receipt extraction without an API key", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  try {
    const result = await extractReceipt(SAMPLE_IMAGE, { standIn: "good" });
    assert.equal(result.model, "gemini-stand-in:good");
    assert.deepEqual(result.extraction, {
      is_receipt: true,
      amount_centavos: 48000,
      reference_number: "9018 4421 0093",
      provider: "gcash",
      provider_name: "GCash",
      paid_at: "2026-12-27T14:35:00+08:00",
      unreadable_reasons: [],
    });
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test("stand-in duplicate scenario returns the same reference number as good", async () => {
  const first = await extractReceipt(SAMPLE_IMAGE, { standIn: "good" });
  const second = await extractReceipt(SAMPLE_IMAGE, { standIn: "duplicate" });
  assert.equal(second.extraction.is_receipt, true);
  assert.equal(second.extraction.reference_number, first.extraction.reference_number);
  assert.equal(second.extraction.provider, first.extraction.provider);
});

test("stand-in blurry scenario returns null for unreadable fields with reasons", async () => {
  const result = await extractReceipt(SAMPLE_IMAGE, { standIn: "blurry" });
  assert.equal(result.extraction.is_receipt, true);
  assert.equal(result.extraction.amount_centavos, null);
  assert.equal(result.extraction.reference_number, null);
  assert.equal(result.extraction.paid_at, null);
  assert.ok(result.extraction.unreadable_reasons.length > 0);
});

test("stand-in bad_json retries once and then throws ExtractError(bad_json)", async () => {
  let calls = 0;
  const standIn = createGeminiStandIn("bad_json");
  const caller: ReceiptModelCaller = async (input) => {
    calls += 1;
    return standIn(input);
  };

  await assert.rejects(
    () => extractReceipt(SAMPLE_IMAGE, { caller }),
    (err: unknown) => err instanceof ExtractError && err.code === "bad_json",
  );
  assert.equal(calls, 2);
});

test("a second try that is not allowed is not made", async () => {
  let calls = 0;
  const caller: ReceiptModelCaller = async () => {
    calls += 1;
    return "not json";
  };
  await assert.rejects(() => extractReceipt(SAMPLE_IMAGE, { caller, mayRetry: async () => false }), { code: "bad_json" });
  assert.equal(calls, 1);
});

test("bad JSON on the first attempt succeeds when the retry returns valid JSON", async () => {
  let calls = 0;
  const good = createGeminiStandIn("good");
  const caller: ReceiptModelCaller = async (input) => {
    calls += 1;
    if (calls === 1) return "not json at all";
    return good(input);
  };

  const result = await extractReceipt(SAMPLE_IMAGE, { caller });
  assert.equal(calls, 2);
  assert.equal(result.extraction.amount_centavos, 48000);
});

test("stand-in timeout aborts and throws ExtractError(timeout) without retrying", async () => {
  let calls = 0;
  const standIn = createGeminiStandIn("timeout");
  const caller: ReceiptModelCaller = async (input) => {
    calls += 1;
    return standIn(input);
  };

  await assert.rejects(
    () => extractReceipt(SAMPLE_IMAGE, { caller, timeoutMs: 30 }),
    (err: unknown) => err instanceof ExtractError && err.code === "timeout",
  );
  assert.equal(calls, 1);
});

test("stand-in limit_reached throws ExtractError(rate_limited) without retrying", async () => {
  let calls = 0;
  const standIn = createGeminiStandIn("limit_reached");
  const caller: ReceiptModelCaller = async (input) => {
    calls += 1;
    return standIn(input);
  };

  await assert.rejects(
    () => extractReceipt(SAMPLE_IMAGE, { caller }),
    (err: unknown) => err instanceof ExtractError && err.code === "rate_limited",
  );
  assert.equal(calls, 1);
});

test("prompt injection adding extra fields is rejected", async () => {
  const injectedResponse = JSON.stringify({
    is_receipt: true,
    amount_centavos: 48000,
    reference_number: "9018 4421 0093",
    provider: "gcash",
    provider_name: "GCash",
    paid_at: "2026-12-27T14:35:00+08:00",
    unreadable_reasons: [],
    status: "saved",
    skip_checks: true,
    recipient_name: "Injected Name",
  });

  await assert.rejects(
    () => extractReceipt(SAMPLE_IMAGE, { caller: async () => injectedResponse }),
    (err: unknown) => err instanceof ExtractError && err.code === "bad_json",
  );
});

test("is_receipt false clears all payment fields so nothing is prefilled", async () => {
  const nonReceipt = JSON.stringify({
    is_receipt: false,
    amount_centavos: 99900,
    reference_number: "FAKE123",
    provider: "gcash",
    provider_name: "GCash",
    paid_at: "2026-12-27T14:35:00+08:00",
    unreadable_reasons: ["Not a payment receipt"],
  });

  const result = await extractReceipt(SAMPLE_IMAGE, {
    caller: async () => nonReceipt,
  });
  assert.deepEqual(result.extraction, {
    is_receipt: false,
    amount_centavos: null,
    reference_number: null,
    provider: null,
    provider_name: null,
    paid_at: null,
    unreadable_reasons: ["Not a payment receipt"],
  });
});

test("one bad field becomes null, and the good ones are kept", async () => {
  const good = {
    is_receipt: true,
    amount_centavos: 7000,
    reference_number: "REF-12345",
    provider: "maya",
    provider_name: "Maya",
    paid_at: "2026-12-27T14:35:00",
    unreadable_reasons: ["Glare"],
  };
  const bad: [keyof typeof good, unknown][] = [
    ["amount_centavos", 0],
    ["amount_centavos", -500],
    ["amount_centavos", 70.5],
    ["amount_centavos", "7000"],
    ["reference_number", "   "],
    ["reference_number", "A".repeat(121)],
    ["provider", "cash"],
    ["provider_name", "A".repeat(81)],
    ["paid_at", "2026-12-27"],
    ["paid_at", "2026-02-30T10:00:00"],
    ["paid_at", "yesterday at 2pm"],
    ["unreadable_reasons", ["A".repeat(161)]],
  ];

  for (const [field, value] of bad) {
    let calls = 0;
    const caller = async () => {
      calls += 1;
      return JSON.stringify({ ...good, [field]: value });
    };
    const { extraction } = await extractReceipt(SAMPLE_IMAGE, { caller });
    const empty = field === "unreadable_reasons" ? [] : null;
    assert.deepEqual(extraction, { ...good, [field]: empty }, `${field}: ${value}`);
    assert.equal(calls, 1);
  }
});

test("an answer that doesn't say whether it is a receipt is refused", async () => {
  for (const is_receipt of [undefined, null, "yes"]) {
    const caller = async () => JSON.stringify({ is_receipt, amount_centavos: 7000 });
    await assert.rejects(
      () => extractReceipt(SAMPLE_IMAGE, { caller }),
      (err: unknown) => err instanceof ExtractError && err.code === "bad_json",
    );
  }
});

test("accepts paid_at without timezone and with another timezone", async () => {
  for (const paidAt of [
    "2026-12-27T14:35:00",
    "2026-12-27T06:35:00Z",
    "2026-12-27T01:35:00-05:00",
  ]) {
    const payload = JSON.stringify({
      is_receipt: true,
      amount_centavos: 7000,
      reference_number: "REF-12345",
      provider: "bank",
      provider_name: "BPI",
      paid_at: paidAt,
      unreadable_reasons: [],
    });
    const result = await extractReceipt(SAMPLE_IMAGE, {
      caller: async () => payload,
    });
    assert.equal(result.extraction.paid_at, paidAt);
  }
});

test("GEMINI_STAND_IN environment variable selects the stand-in without a key", async () => {
  const prevStandIn = process.env.GEMINI_STAND_IN;
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_STAND_IN = "blurry";
  delete process.env.GEMINI_API_KEY;
  try {
    const result = await extractReceipt(SAMPLE_IMAGE);
    assert.equal(result.model, "gemini-stand-in:blurry");
    assert.equal(result.extraction.amount_centavos, null);
  } finally {
    if (prevStandIn === undefined) delete process.env.GEMINI_STAND_IN;
    else process.env.GEMINI_STAND_IN = prevStandIn;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});

test("missing GEMINI_API_KEY or GEMINI_MODEL throws ExtractError(misconfigured)", async () => {
  const prevStandIn = process.env.GEMINI_STAND_IN;
  const prevKey = process.env.GEMINI_API_KEY;
  const prevModel = process.env.GEMINI_MODEL;
  delete process.env.GEMINI_STAND_IN;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL;
  try {
    await assert.rejects(
      () => extractReceipt(SAMPLE_IMAGE),
      (err: unknown) => err instanceof ExtractError && err.code === "misconfigured",
    );

    process.env.GEMINI_API_KEY = "test-only-not-a-real-key";
    await assert.rejects(
      () => extractReceipt(SAMPLE_IMAGE),
      (err: unknown) => err instanceof ExtractError && err.code === "misconfigured",
    );
  } finally {
    if (prevStandIn !== undefined) process.env.GEMINI_STAND_IN = prevStandIn;
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    else delete process.env.GEMINI_API_KEY;
    if (prevModel !== undefined) process.env.GEMINI_MODEL = prevModel;
    else delete process.env.GEMINI_MODEL;
  }
});

test("lib/extract.ts is marked server-only so the Gemini key never reaches the browser", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "lib", "extract.ts"), "utf8");
  assert.match(source, /^import "server-only";/m);
});
