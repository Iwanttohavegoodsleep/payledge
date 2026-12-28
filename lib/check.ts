import { toCentavos } from "@/lib/money";

export const providers = { gcash: "GCash", maya: "Maya", bank: "Bank", other: "Other wallet" } as const;
export type Provider = keyof typeof providers;

/** Only these need the name of the bank or app. */
export const needsName = (provider: string) => provider === "bank" || provider === "other";

/** What the receipt was paid with, such as "GCash" or "BPI". */
export const paidWith = (provider: Provider, name: string | null) => name ?? providers[provider];

export type CheckState = { error?: string; field?: "amount" | "reference" | "provider" | "name" };

type Checked = { amount: number; reference: string; provider: Provider; name: string | null };

/** Reads the form of the check screen. Gives the values, or what is wrong and where. */
export function readCheck(form: FormData): Checked | Required<CheckState> {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const amount = toCentavos(text("amount"));
  if (!amount) return { field: "amount", error: "Type the amount in pesos, such as 480 or 1,250.50." };
  const reference = text("reference");
  if (!/[a-z0-9]/i.test(reference)) return { field: "reference", error: "Type the reference number on the receipt." };
  if (reference.length > 120) return { field: "reference", error: "That reference number is too long. Check it with the photo." };
  const provider = text("provider");
  if (!Object.hasOwn(providers, provider)) return { field: "provider", error: "Choose what the customer paid with." };
  if (!needsName(provider)) return { amount, reference, provider: provider as Provider, name: null };
  const name = text("name");
  if (!name) return { field: "name", error: provider === "bank" ? "Type the name of the bank." : "Type the name of the app." };
  if (name.length > 80) return { field: "name", error: "That name is too long. Use at most 80 characters." };
  return { amount, reference, provider: provider as Provider, name };
}

export type DraftNotice = {
  heading: string;
  body: string;
  problem: boolean;
  canRetry: boolean;
};

type DraftReading = {
  is_receipt: boolean;
  amount_centavos: number | null;
  reference_number: string | null;
  provider: string | null;
  provider_name: string | null;
  unreadable_reasons: string[];
};

/** Plain-language heading and next step for a draft on the check screen. */
export function draftNotice(reading: DraftReading | undefined, aiProblem: string | null): DraftNotice {
  if (reading) {
    if (!reading.is_receipt) {
      return {
        heading: "Is this a receipt?",
        body: "We couldn't find a payment in this photo. Take a new photo, discard this draft, or type what it shows.",
        problem: true,
        canRetry: false,
      };
    }
    const name = (reading.provider && needsName(reading.provider) && reading.provider_name) || "";
    const complete = Boolean(
      reading.amount_centavos && reading.reference_number && reading.provider && (name || !needsName(reading.provider)),
    );
    if (complete) {
      return {
        heading: "Same as the photo?",
        body: "Compare each value with the photo, and fix what is wrong.",
        problem: false,
        canRetry: false,
      };
    }
    const reasons = reading.unreadable_reasons.filter(Boolean).join(". ");
    return {
      heading: "The photo is hard to read",
      body: reasons
        ? `${reasons}. Take a new photo, or type what the photo shows.`
        : "We couldn't read all of it. Take a new photo, or type what the photo shows.",
      problem: true,
      canRetry: false,
    };
  }

  if (aiProblem === "timeout") {
    return {
      heading: "Reading timed out",
      body: "The receipt reader took too long. Try reading again, take a new photo, or type what the photo shows.",
      problem: true,
      canRetry: true,
    };
  }
  if (aiProblem === "rate_limited" || aiProblem === "daily_limit") {
    return {
      heading: "Reading limit reached",
      body: "The receipt reader reached its limit for now. Type what the photo shows, or try again later.",
      problem: true,
      canRetry: true,
    };
  }
  if (aiProblem) {
    return {
      heading: "Couldn't read the photo",
      body: "The receipt reader couldn't read this photo. Try reading again, take a new photo, or type what the photo shows.",
      problem: true,
      canRetry: true,
    };
  }
  return {
    heading: "Type what the photo shows",
    body: "We couldn't read all of it. Fill in what is missing, try reading again, or scan the receipt again.",
    problem: false,
    canRetry: true,
  };
}
