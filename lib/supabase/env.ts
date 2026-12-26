// Next.js replaces these names at build time, so each must be written out in full.
export function supabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("Supabase is not set up. For local work, start Docker and run `npm run db:start`.");
  }
  return { url, key };
}
