import { z } from "zod";
import { readMember } from "@/lib/auth/read-member";
import { getUser } from "@/lib/auth/user";
import { retryReceipt } from "@/lib/receipts";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Reading takes at most 20 seconds. The rest is for saving on a slow day.
export const maxDuration = 60;

const refuse = (status: number, problem: string) => Response.json({ problem }, { status });

/** Retries reading an existing draft's stored photo. Counts toward the store's daily AI limit. */
export async function POST(_request: Request, context: RouteContext<"/api/receipts/[id]/extract">) {
  const user = await getUser();
  if (!user) return refuse(401, "signed_out");
  const member = await readMember(await createClient(), user.id);
  if (!member) return refuse(403, "no_store");

  const { id } = await context.params;
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return refuse(400, "bad_request");

  const paymentId = parsed.data.toLowerCase();
  const outcome = await retryReceipt(createAdminClient(), { paymentId, userId: user.id });
  if (!outcome) return refuse(404, "not_found");
  if (outcome.problem) console.error("Retrying a receipt reading failed:", outcome.problem);
  return Response.json({ id: paymentId, ...outcome });
}
