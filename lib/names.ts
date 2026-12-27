/** What is wrong with the name of a store or person, or null. The database has the same limit of 80. */
export function nameProblem(name: string, what: string) {
  const trimmed = name.trim();
  // Also refuses names made only of invisible characters.
  if (!/[^\s\p{Cc}\p{Cf}]/u.test(trimmed)) return `Type ${what}.`;
  if ([...trimmed].length > 80) return "Use at most 80 characters.";
  return null;
}
