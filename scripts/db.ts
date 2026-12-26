// Saves what the Supabase CLI prints. A shell `>` would empty the file first, even when the command fails.
import { execSync } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const names = {
  "api.url": "NEXT_PUBLIC_SUPABASE_URL",
  "auth.publishable_key": "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "auth.secret_key": "SUPABASE_SECRET_KEY",
};

/** Runs a command and replaces the file only if the output has every needed text. */
export function save(command: string, file: string, needed: string[]) {
  const output = execSync(command, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const missing = needed.filter((text) => !output.includes(text));
  if (missing.length) throw new Error(`The output has no ${missing.join(", ")}`);
  writeFileSync(`${file}.tmp`, output, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2] === "types" ? "lib/database.types.ts" : ".env.development.local";
  try {
    if (process.argv[2] === "types") {
      save("supabase gen types --schema public --agent=no", file, ["export type Database"]);
    } else {
      const rename = Object.entries(names).map(([from, to]) => `--override-name ${from}=${to}`);
      save(`supabase status -o env --agent=no ${rename.join(" ")}`, file, Object.values(names).map((name) => `${name}=`));
    }
    console.log(`Saved ${file}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    console.error(`\n${file} was not changed. Supabase is not fully running. Run: npm run db:stop && npm run db:start`);
    process.exit(1);
  }
}
