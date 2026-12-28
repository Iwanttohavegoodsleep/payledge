import { needsName } from "@/lib/check";
import type { ReceiptExtraction } from "@/lib/extract";

/**
 * What to say above the values of a draft. `again` is whether the AI may try the same photo again, and `ready` whether
 * the values only need a look.
 */
type Message = { heading: string; text: string; again?: boolean; ready?: boolean };

const typed = "If you type it in, the owner sees that it was typed by hand.";

/** `problem` is why there is no reading. It comes from the address of the page, so it can be anything. */
export function readingMessage(reading: ReceiptExtraction | undefined, problem?: unknown): Message {
  if (!reading) {
    if (problem === "daily_limit") {
      return { heading: "No more readings today", text: "The photo is saved, but your store has used all its readings for today. Type what it shows." };
    }
    if (problem === "timeout") {
      return { heading: "Reading took too long", text: "The photo is saved. Read it again, or type what it shows.", again: true };
    }
    if (problem === "rate_limited") {
      return { heading: "Too many receipts at once", text: "The photo is saved. Read it again in a minute, or type what it shows.", again: true };
    }
    return { heading: "This receipt was not read", text: "The photo is saved. Read it again, or type what it shows.", again: true };
  }
  if (!reading.is_receipt) {
    return { heading: "Is this a receipt?", text: "We couldn't find a payment in this photo. Take it again, or type what it shows." };
  }
  const missing = [!reading.amount_centavos && "the amount", !reading.reference_number && "the reference number"].filter(Boolean);
  if (missing.length > 0) {
    return {
      heading: `We couldn't read ${missing.join(" and ")}`,
      text: `Move the phone out of the light, hold it still and take the photo again. ${typed}`,
    };
  }
  if (!reading.provider || (needsName(reading.provider) && !reading.provider_name)) {
    return { heading: "What was it paid with?", text: "We couldn't read that. Fill it in, and compare the rest with the photo.", ready: true };
  }
  return { heading: "Same as the photo?", text: "Compare each value with the photo, and fix what is wrong.", ready: true };
}

/** Whether a person had to type the amount or the reference number, because the AI couldn't read it. */
export const typedByHand = (reading: ReceiptExtraction | undefined) => !reading?.amount_centavos || !reading.reference_number;

/** Whether the store used its 200 readings for today, by the same rule as start_receipt in the database. */
export function limitReached({ ai_day, ai_reads }: { ai_day: string | null; ai_reads: number }, timeZone: string, now = new Date()) {
  // Written as 2026-12-28, like the day in the database.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return ai_day !== null && ai_day >= today && ai_reads >= 200;
}
