import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/database.types";
import { supabaseEnv } from "@/lib/supabase/env";

type CookieStore = Pick<Awaited<ReturnType<typeof cookies>>, "getAll" | "set">;

/** For pages, actions and routes, as the signed-in person. Make a new one for each request. */
export async function createClient() {
  return clientWith(await cookies());
}

export function clientWith(store: CookieStore) {
  const { url, key } = supabaseEnv();
  return createServerClient<Database>(url, key, {
    // Without a limit, people would look at "Loading" for a minute when the database is down.
    db: { timeout: 8000 },
    cookies: {
      getAll: () => store.getAll(),
      setAll(items) {
        try {
          for (const { name, value, options } of items) store.set(name, value, options);
        } catch {
          // Pages can't set cookies. proxy.ts has already refreshed the session.
        }
      },
    },
  });
}
