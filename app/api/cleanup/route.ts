import { createHash, timingSafeEqual } from "node:crypto";
import { deleteOldPhotos } from "@/lib/cleanup";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 60;

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Runs once a day, see vercel.json. Vercel sends CRON_SECRET with it, and nobody else knows it. */
export async function GET(request: Request) {
  const sent = request.headers.get("authorization") ?? "";
  const secret = process.env.CRON_SECRET;
  if (!secret || !timingSafeEqual(hash(sent), hash(`Bearer ${secret}`))) return new Response(null, { status: 401 });

  try {
    return Response.json({ photos: await deleteOldPhotos(createAdminClient()) });
  } catch (error) {
    console.error("The daily cleanup failed:", error);
    return Response.json({ photos: null }, { status: 500 });
  }
}
