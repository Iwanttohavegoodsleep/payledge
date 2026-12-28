import { toCentavos } from "@/lib/money";

export const providers = { gcash: "GCash", maya: "Maya", bank: "Bank", other: "Other wallet" } as const;
export type Provider = keyof typeof providers;

/** Only these need the name of the bank or app. */
export const needsName = (provider: string) => provider === "bank" || provider === "other";

/** What the receipt was paid with, such as "GCash" or "BPI". */
export const paidWith = (provider: Provider, name: string | null) => name ?? providers[provider];

/** Whether two receipts count as one, by the same rule as the database: letters and numbers only, and the same provider. */
export function sameUse(a: { provider: string; reference: string }, b: typeof a) {
  const key = (text: string) => text.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return a.provider === b.provider && key(a.reference) !== "" && key(a.reference) === key(b.reference);
}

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
