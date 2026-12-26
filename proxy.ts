import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "@/lib/supabase/env";

/** Refreshes the sign-in session. It does not protect pages: each page and action checks the user itself. */
export async function proxy(request: NextRequest) {
  const { url, key } = supabaseEnv();
  // Supabase can call setAll more than once, and sends the headers only the first time. Collect both.
  const changed = new Map<string, { value: string; options: CookieOptions }>();
  const headers: Record<string, string> = {};
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(items, noCache) {
        for (const { name, value, options } of items) {
          if (options.maxAge === 0) request.cookies.delete(name);
          else request.cookies.set(name, value);
          changed.set(name, { value, options });
        }
        Object.assign(headers, noCache);
      },
    },
  });
  try {
    // Keep this right after createServerClient. Removing it signs people out at random.
    await supabase.auth.getClaims();
  } catch {
    // A damaged session cookie makes Supabase throw. Remove it, or every page would fail too.
    for (const { name } of request.cookies.getAll()) {
      if (!/^sb-.+-auth-token/.test(name)) continue;
      request.cookies.delete(name);
      changed.set(name, { value: "", options: { path: "/", maxAge: 0 } });
    }
    headers["Cache-Control"] = "private, no-store";
  }
  const response = NextResponse.next({ request });
  for (const [name, { value, options }] of changed) response.cookies.set(name, value, options);
  // Without these, a cache could give one person's session to another.
  for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
