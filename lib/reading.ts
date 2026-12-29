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
      return { heading: "No more readings today", text: "The photo is saved, but the readings for today are used up. Type what it shows." };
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

/** For a draft that nobody finished before its photo was deleted. */
export const photoDeleted: Message = {
  heading: "The photo was deleted",
  text: "Photos are kept for 7 days. If you still have the receipt, check the values and save. If not, discard this one.",
};

/** Whether a person had to type the amount or the reference number, because the AI couldn't read it. */
export const typedByHand = (reading: ReceiptExtraction | undefined) => !reading?.amount_centavos || !reading.reference_number;
