import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { demoPath, demoReading, demoReceipts, type DemoPicture } from "@/lib/demo";
import { dayBoundsUtc, dayInZone, shiftDay } from "@/lib/receipt-summary";

const timeZone = "Asia/Manila"; // what a new store gets
const hour = 3_600_000;
/** More than this in an hour is not visitors. Each start makes three logins. */
const startsPerHour = 100;

type People = { owner: string; ana: string; leo: string };
type Entry = { picture: DemoPicture; by: "ana" | "leo"; arrived?: boolean; again?: boolean };

const today: Entry[] = [
  { picture: "bread", by: "ana", arrived: true },
  { picture: "coffee", by: "leo", arrived: true },
  { picture: "groceries", by: "ana" },
  { picture: "snacks", by: "leo" },
  { picture: "rice", by: "ana" },
  // The same receipt a second time, so the list has one that was used twice.
  { picture: "bread", by: "leo", again: true },
  { picture: "supplies", by: "leo" },
];
const yesterday: (Entry & { at: number })[] = [
  { picture: "eggs", by: "ana", arrived: true, at: 8.4 },
  { picture: "lunch", by: "leo", arrived: true, at: 11.8 },
  { picture: "drinks", by: "leo", arrived: true, at: 12.3 },
  { picture: "party-order", by: "ana", arrived: true, at: 17.1 },
];

/** The receipts that a new demo store starts with, some from yesterday and some from the last hours of today. */
export function demoPayments({ owner, ...cashiers }: People, now = new Date()) {
  const day = dayInZone(now, timeZone);
  const start = Date.parse(dayBoundsUtc(day, timeZone).start);
  const dayBefore = Date.parse(dayBoundsUtc(shiftDay(day, -1), timeZone).start);
  // Just after midnight there is little of today yet, but every receipt of today must still be in the past.
  const from = Math.max(start, now.getTime() - 9 * hour);
  const step = (now.getTime() - from) / (today.length + 1);

  const ids = new Map<DemoPicture, string>();
  return [
    ...yesterday.map((entry) => ({ ...entry, time: dayBefore + entry.at * hour })),
    ...today.map((entry, index) => ({ ...entry, time: from + step * (index + 1) })),
  ].map(({ picture, by, arrived, again, time }: Entry & { time: number }) => {
    const id = randomUUID();
    const first = ids.get(picture);
    if (!again) ids.set(picture, id);
    const captured_at = new Date(time).toISOString();
    return {
      ...demoReceipts[picture],
      id,
      created_by: cashiers[by],
      status: again ? "duplicate" : "saved",
      duplicate_of: again ? first : null,
      captured_at,
      image_path: demoPath(id, picture),
      ai_result: demoReading(picture),
      arrived_at: arrived ? captured_at : null,
      arrived_by: arrived ? owner : null,
    };
  });
}

/**
 * Makes a demo store of its own for one visitor, and clears old ones. Gives the login of its owner, or "busy" when too
 * many were started. Needs the admin client. Leaves nothing behind when it fails.
 */
export async function startDemo(admin: SupabaseClient<Database>, limit = startsPerHour) {
  const started = await admin.rpc("clear_old_demos");
  if (started.error) throw new Error(`Could not clear old demos: ${started.error.code}`);
  if (started.data >= limit) return "busy";

  const make = async (name: string) => {
    const login = { email: `${name}-${randomUUID().slice(0, 13)}@example.com`, password: randomUUID() };
    // Visitors can't change app_metadata. clear_old_demos finds the login by it.
    const { data, error } = await admin.auth.admin.createUser({ ...login, email_confirm: true, app_metadata: { demo: true } });
    if (error) return { error: error.code ?? "unknown" };
    return { id: data.user.id, login };
  };
  const made = await Promise.all([make("bea"), make("ana"), make("leo")]);
  const [bea, ana, leo] = made;
  let problem: string | undefined;
  if (bea.id && ana.id && leo.id) {
    const people = [
      { id: bea.id, role: "owner", name: "Bea" },
      { id: ana.id, role: "cashier", name: "Ana" },
      { id: leo.id, role: "cashier", name: "Leo" },
    ];
    const receipts = demoPayments({ owner: bea.id, ana: ana.id, leo: leo.id });
    const args = { store_name: "Bea's Store", people, receipts, hourly_limit: limit };
    // Also when the request itself fails, the logins must go.
    const { error } = await admin.rpc("start_demo", args).then((answer) => answer, () => ({ error: { code: "no_answer" } }));
    if (!error) return bea.login;
    problem = error.code;
  }
  for (const { id } of made) {
    const left = id && (await admin.auth.admin.deleteUser(id)).error;
    // clear_old_demos deletes it after a day.
    if (left) console.error("A demo login was not cleaned up:", id, left.code);
  }
  // Others started at the same moment.
  if (problem === "54000") return "busy";
  throw new Error(`Could not make a demo store: ${problem ?? made.map(({ error }) => error ?? "ok").join(", ")}`);
}
