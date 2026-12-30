"use server";

import { refresh } from "next/cache";
import { requireMember } from "@/lib/auth/member";

/** Loads the data of the open page again. */
export async function reloadPage() {
  await requireMember();
  refresh();
}
