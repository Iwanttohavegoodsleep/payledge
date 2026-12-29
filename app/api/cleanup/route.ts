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

  const admin = createAdminClient();
  // One that fails must not stop the other.
  const [photos, demos] = await Promise.allSettled([
    deleteOldPhotos(admin),
    admin.rpc("clear_old_demos").then(({ error }) => {
      if (error) throw new Error(`Could not clear old demos: ${error.code}`);
    }),
  ]);
  const failed = [photos, demos].filter((result) => result.status === "rejected");
  for (const { reason } of failed) console.error("The daily cleanup failed:", reason);
  return Response.json({ photos: photos.status === "fulfilled" ? photos.value : null }, { status: failed.length ? 500 : 200 });
}
