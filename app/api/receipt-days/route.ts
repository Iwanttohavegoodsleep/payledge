import type { NextRequest } from "next/server";
import { readMember } from "@/lib/auth/read-member";
import { getUser } from "@/lib/auth/user";
import { isValidDay } from "@/lib/calendar";
import { createClient } from "@/lib/supabase/server";

const refuse = (status: number, problem: string) => Response.json({ problem }, { status });

/**
 * How many receipts this person can see on each day of a YYYY-MM month. Days without any are left out. Not a server
 * action: those wait for each other, so looking through the months would hold up a tick or a sign-out.
 */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return refuse(401, "signed_out");
  const supabase = await createClient();
  if (!(await readMember(supabase, user.id))) return refuse(403, "no_store");
  const month = `${request.nextUrl.searchParams.get("month")}-01`;
  if (!isValidDay(month)) return refuse(400, "not_a_month");

  const { data, error } = await supabase.rpc("days_with_receipts", { month });
  if (error) {
    console.error("Could not count receipts:", error.code);
    return refuse(500, "failed");
  }
  const days = Object.fromEntries(data.map(({ day, receipts }) => [day, receipts]));
  return Response.json({ days }, { headers: { "Cache-Control": "private, no-store" } });
}
