/** How many photos the AI may read in a day for the whole app, which caps what it can cost. Each store also has its own limit, in the database. */
export function appReadsPerDay() {
  const set = process.env.AI_READS_PER_DAY?.trim();
  if (!set) return 100;
  const limit = Number(set);
  if (!Number.isInteger(limit) || limit < 0 || limit > 2_147_483_647) throw new Error("AI_READS_PER_DAY must be a whole number.");
  return limit;
}
