import { z } from "zod";
import { readMember } from "@/lib/auth/read-member";
import { getUser } from "@/lib/auth/user";
import { isJpeg, maxPhotoBytes, saveReceipt } from "@/lib/receipts";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Reading takes at most 20 seconds. The rest is for saving on a slow day.
export const maxDuration = 60;

const refuse = (status: number, problem: string) => Response.json({ problem }, { status });

/** Takes a form with `id`, made by the phone, and `photo`, a JPEG. */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return refuse(401, "signed_out");
  const member = await readMember(await createClient(), user.id);
  if (!member) return refuse(403, "no_store");
  // The demo takes no photos and never asks the AI.
  if (member.store.demo) return refuse(403, "demo");

  // Stops a big file early when the browser gives the size, as they all do. The form adds a little around the photo.
  // Without the size, proxy.ts keeps at most 10 MB, and the real size is checked below.
  if (Number(request.headers.get("content-length")) > maxPhotoBytes + 10_000) return refuse(413, "too_big");
  const form = await request.formData().catch(() => null);
  const id = z.uuid().safeParse(form?.get("id"));
  const file = form?.get("photo");
  if (!id.success || !(file instanceof File)) return refuse(400, "bad_request");
  if (file.size > maxPhotoBytes) return refuse(413, "too_big");
  const photo = new Uint8Array(await file.arrayBuffer());
  if (!isJpeg(photo)) return refuse(415, "not_a_photo");

  // Postgres writes ids in small letters, and the photo's path must match.
  const paymentId = id.data.toLowerCase();
  const outcome = await saveReceipt(createAdminClient(), { paymentId, storeId: member.store.id, userId: user.id, photo });
  if (!outcome) return refuse(409, "id_taken");
  if (outcome.problem) console.error("A receipt was not read:", outcome.problem);
  return Response.json({ id: paymentId, ...outcome });
}
