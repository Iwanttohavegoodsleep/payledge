export type StandInScenario =
  | "good"
  | "duplicate"
  | "blurry"
  | "bad_json"
  | "timeout"
  | "limit_reached";

export type ReceiptModelInput = {
  imageBase64: string;
  mimeType: string;
  model: string;
  systemInstruction: string;
  prompt: string;
  responseJsonSchema: Record<string, unknown>;
  signal: AbortSignal;
};

export type ReceiptModelCaller = (input: ReceiptModelInput) => Promise<string>;

const SCENARIOS = new Set<StandInScenario>([
  "good",
  "duplicate",
  "blurry",
  "bad_json",
  "timeout",
  "limit_reached",
]);

export function isStandInScenario(value: string): value is StandInScenario {
  return SCENARIOS.has(value as StandInScenario);
}

export const STAND_IN_MODEL = "gemini-stand-in";

const GOOD_RESPONSE = JSON.stringify({
  is_receipt: true,
  amount_centavos: 48000,
  reference_number: "9018 4421 0093",
  provider: "gcash",
  provider_name: "GCash",
  paid_at: "2026-12-27T14:35:00+08:00",
  unreadable_reasons: [],
});

const DUPLICATE_RESPONSE = JSON.stringify({
  is_receipt: true,
  amount_centavos: 48000,
  reference_number: "9018 4421 0093",
  provider: "gcash",
  provider_name: "GCash",
  paid_at: "2026-12-27T14:35:00+08:00",
  unreadable_reasons: [],
});

const BLURRY_RESPONSE = JSON.stringify({
  is_receipt: true,
  amount_centavos: null,
  reference_number: null,
  provider: "gcash",
  provider_name: "GCash",
  paid_at: null,
  unreadable_reasons: ["Photo is blurry", "Amount and reference number could not be read"],
});

class StandInRateLimitError extends Error {
  status = 429;
  constructor() {
    super("Resource exhausted: rate limit reached");
    this.name = "ApiError";
  }
}

/**
 * Stand-in for Gemini used in tests and local work without an API key.
 */
export function createGeminiStandIn(scenario: StandInScenario): ReceiptModelCaller {
  return async ({ signal }) => {
    if (signal.aborted) {
      throw new DOMException("The operation was aborted.", "AbortError");
    }

    switch (scenario) {
      case "good":
        return GOOD_RESPONSE;
      case "duplicate":
        return DUPLICATE_RESPONSE;
      case "blurry":
        return BLURRY_RESPONSE;
      case "bad_json":
        return "{not valid json";
      case "limit_reached":
        throw new StandInRateLimitError();
      case "timeout":
        return await new Promise<string>((_resolve, reject) => {
          const onAbort = () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          };
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener("abort", onAbort, { once: true });
        });
    }
  };
}
