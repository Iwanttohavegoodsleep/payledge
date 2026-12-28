import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { ExtractError, extractReceipt, type ExtractErrorCode, type ExtractReceiptOptions, type ReceiptExtraction } from "@/lib/extract";

type Client = SupabaseClient<Database>;

export const maxPhotoBytes = 4 * 1024 * 1024;
const bucket = "receipts";
const mimeType = "image/jpeg";

/** Looks at the first bytes, because a file's name and type can say anything. */
export const isJpeg = (file: Uint8Array) => file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff;

export const photoPath = (storeId: string, paymentId: string) => `${storeId}/${paymentId}.jpg`;

type Receipt = { paymentId: string; storeId: string; userId: string; photo: Uint8Array };
/** Without a reading, `problem` says why. The photo and the draft are saved all the same. */
type Outcome =
  | { reading: ReceiptExtraction; problem: null }
  | { reading: null; problem: ExtractErrorCode | "daily_limit" | "not_a_draft" };

/**
 * Saves the photo and a draft, and then lets the AI read the photo. Safe to repeat with the same payment id.
 * Returns null if the payment belongs to someone else. Needs the admin client, so check the person first.
 */
export async function saveReceipt(admin: Client, receipt: Receipt, options?: ExtractReceiptOptions): Promise<Outcome | null> {
  const { paymentId, storeId, userId } = receipt;
  const path = photoPath(storeId, paymentId);
  const photos = admin.storage.from(bucket);

  const upload = await photos.upload(path, receipt.photo, { contentType: mimeType });
  const sentBefore = upload.error && "statusCode" in upload.error && upload.error.statusCode === "409";
  if (upload.error && !sentBefore) throw new Error(`Could not save the photo: ${upload.error.message}`);

  const started = await admin.rpc("start_receipt", { payment_id: paymentId, member_id: userId, photo_path: path }).single();
  if (started.error?.code === "42501") {
    // Nobody could see or remove a photo without a payment. After any other error the draft may exist, so keep it then.
    if (!sentBefore) await photos.remove([path]);
    return null;
  }
  if (started.error) throw new Error(`Could not start the receipt: ${started.error.code}`);
  // Saved or discarded before the phone sent it again.
  if (!started.data.is_draft) return { reading: null, problem: "not_a_draft" };
  if (started.data.reading) return { reading: started.data.reading as ReceiptExtraction, problem: null };
  if (!started.data.may_read) {
    await recordProblem(admin, paymentId, "daily_limit");
    return { reading: null, problem: "daily_limit" };
  }

  let image = receipt.photo;
  if (sentBefore) {
    // Read the photo that is kept, or a second photo could give the values for the first.
    const kept = await photos.download(path);
    if (kept.error) throw new Error(`Could not open the photo: ${kept.error.message}`);
    image = new Uint8Array(await kept.data.arrayBuffer());
  }

  return runExtraction(admin, paymentId, image, options);
}

/**
 * Retries reading a draft whose photo is already stored. Counts toward the store's daily AI limit.
 * Returns null if the payment does not belong to this active member.
 */
export async function retryReceipt(
  admin: Client,
  receipt: { paymentId: string; userId: string },
  options?: ExtractReceiptOptions,
): Promise<Outcome | null> {
  const { paymentId, userId } = receipt;
  const retried = await admin.rpc("retry_receipt", { payment_id: paymentId, member_id: userId }).single();
  if (retried.error?.code === "42501") return null;
  if (retried.error) throw new Error(`Could not retry the receipt: ${retried.error.code}`);
  if (!retried.data.is_draft) return { reading: null, problem: "not_a_draft" };
  if (retried.data.reading) return { reading: retried.data.reading as ReceiptExtraction, problem: null };
  if (!retried.data.photo_path) return { reading: null, problem: "not_a_draft" };
  if (!retried.data.may_read) {
    await recordProblem(admin, paymentId, "daily_limit");
    return { reading: null, problem: "daily_limit" };
  }

  const kept = await admin.storage.from(bucket).download(retried.data.photo_path);
  if (kept.error) throw new Error(`Could not open the photo: ${kept.error.message}`);
  const image = new Uint8Array(await kept.data.arrayBuffer());

  return runExtraction(admin, paymentId, image, options);
}

async function runExtraction(
  admin: Client,
  paymentId: string,
  image: Uint8Array,
  options?: ExtractReceiptOptions,
): Promise<Outcome> {
  try {
    const { extraction, model } = await extractReceipt({ image, mimeType }, options);
    const saved = await admin.rpc("save_extraction", { payment_id: paymentId, new_reading: extraction, model });
    if (saved.error) throw new Error(`Could not save the reading: ${saved.error.code}`);
    // Two requests at once can both read the photo. Both answer with the reading that was kept.
    if (saved.data) return { reading: saved.data as ReceiptExtraction, problem: null };
    // Saved or discarded while the AI was reading.
    return { reading: null, problem: "not_a_draft" };
  } catch (error) {
    if (!(error instanceof ExtractError)) throw error;
    await recordProblem(admin, paymentId, error.code);
    return { reading: null, problem: error.code };
  }
}

async function recordProblem(admin: Client, paymentId: string, problem: string) {
  const { error } = await admin.rpc("record_extraction_problem", { payment_id: paymentId, problem });
  if (error) console.error("Could not record the reading problem:", error.code);
}

/** A link to a photo that works for 5 minutes, or null if this person may not see it. Use the person's own client. */
export async function photoLink(supabase: Client, path: string) {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 5 * 60);
  if (!error) return data.signedUrl;
  if ("statusCode" in error && error.statusCode === "404") return null;
  throw new Error(`Could not make a photo link: ${error.message}`);
}
