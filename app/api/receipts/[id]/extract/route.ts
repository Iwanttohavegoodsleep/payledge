import { z } from "zod";
import { readMember } from "@/lib/auth/read-member";
import { getUser } from "@/lib/auth/user";
import { readAgain } from "@/lib/receipts";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// As in the route that takes the photo.
export const maxDuration = 60;

const refuse = (status: number, problem: string) => Response.json({ problem }, { status });

/** Lets the AI read the saved photo of a draft again, after it failed. */
export async function POST(_: Request, { params }: RouteContext<"/api/receipts/[id]/extract">) {
  const user = await getUser();
  if (!user) return refuse(401, "signed_out");
  const member = await readMember(await createClient(), user.id);
  if (!member) return refuse(403, "no_store");
  // The demo takes no photos and never asks the AI.
  if (member.store.demo) return refuse(403, "demo");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return refuse(404, "not_found");

  const paymentId = id.data.toLowerCase();
  const outcome = await readAgain(createAdminClient(), { paymentId, storeId: member.store.id, userId: user.id });
  if (!outcome) return refuse(404, "not_found");
  if (outcome.problem) console.error("A receipt was not read:", outcome.problem);
  return Response.json({ id: paymentId, ...outcome });
}
