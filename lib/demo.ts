import type { ReceiptExtraction } from "@/lib/extract";

/** Everything in the demo is made up: the store, the people, the bank, the amounts and the reference numbers. */
type Payment = Pick<ReceiptExtraction, "provider" | "amount_centavos" | "reference_number"> & { provider_name?: string | null };

/** What each receipt says. The pictures in public/demo have the same names, and scripts/demo-photos.mts draws them from this. */
export const demoReceipts = {
  "bread": { provider: "gcash", amount_centavos: 18500, reference_number: "7003 118 240 561" },
  "coffee": { provider: "maya", amount_centavos: 9550, reference_number: "MX41 77D2 90KA" },
  "groceries": { provider: "gcash", amount_centavos: 125000, reference_number: "7003 552 908 114" },
  "rice": { provider: "bank", provider_name: "Sample Bank", amount_centavos: 230000, reference_number: "SB-2207-4419" },
  "snacks": { provider: "gcash", amount_centavos: 6000, reference_number: "7003 700 316 482" },
  "supplies": { provider: "maya", amount_centavos: 34000, reference_number: "MX41 80F6 12LC" },
  "eggs": { provider: "gcash", amount_centavos: 24000, reference_number: "7002 914 665 037" },
  "drinks": { provider: "maya", amount_centavos: 41500, reference_number: "MX40 63B8 55TR" },
  "party-order": { provider: "bank", provider_name: "Sample Bank", amount_centavos: 310000, reference_number: "SB-2206-1873" },
  "lunch": { provider: "gcash", amount_centavos: 15000, reference_number: "7002 988 407 229" },
  "new": { provider: "gcash", amount_centavos: 48000, reference_number: "7003 846 175 390" },
  "blurry": { provider: "gcash", amount_centavos: 27500, reference_number: "7003 861 442 075" },
} as const satisfies Record<string, Payment>;
export type DemoPicture = keyof typeof demoReceipts;

/** The stored answer for a picture, as the AI would give it. */
export function demoReading(picture: DemoPicture): ReceiptExtraction {
  const { provider, amount_centavos, reference_number, provider_name = null }: Payment = demoReceipts[picture];
  const blurry = picture === "blurry";
  return {
    is_receipt: true,
    amount_centavos: blurry ? null : amount_centavos,
    reference_number: blurry ? null : reference_number,
    provider,
    provider_name,
    paid_at: null,
    unreadable_reasons: blurry ? ["The photo is blurry"] : [],
  };
}

/** The three receipts that a visitor can scan. */
export const demoSamples = [
  { picture: "new", name: "A new payment", text: "Nobody has scanned this one yet." },
  { picture: "groceries", name: "One that was already used", text: "A cashier saved this receipt earlier today." },
  { picture: "blurry", name: "A blurry photo", text: "The amount and number can't be read." },
] as const satisfies { picture: DemoPicture; name: string; text: string }[];

export const isDemoSample = (picture: unknown): picture is DemoPicture =>
  demoSamples.some((sample) => sample.picture === picture);

/** The picture comes with the app, so a demo payment has no photo in storage. The id makes each path different. */
export const demoPath = (paymentId: string, picture: DemoPicture) => `demo/${paymentId}/${picture}.jpg`;

/** The address of a demo picture, or null for a photo of a real store, whose path starts with the store's id. */
export const demoPictureUrl = (path: string) => (path.startsWith("demo/") ? `/demo/${path.split("/").at(-1)}` : null);
