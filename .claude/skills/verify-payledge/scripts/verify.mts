// Starts a clean Payledge for checking a change, and stops it again. See ../SKILL.md.
import { execSync, spawn, spawnSync } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { parseEnv } from "node:util";

const envFile = ".env.development.local";
const folder = join(".playwright-mcp", "verify");
const runFile = join(folder, "run.json");
const port = Number(process.env.VERIFY_PORT ?? 3200);

type Run = { pid?: number; port: number; evidence: string; startedSupabase: boolean };

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

function readRun(): Run | null {
  if (!existsSync(runFile)) return null;
  try {
    return JSON.parse(readFileSync(runFile, "utf8"));
  } catch {
    stop(`${runFile} is damaged. Stop any server on port ${port}, delete that file, and try again.`);
  }
}

const isLocal = (url: string) => ["localhost", "127.0.0.1"].includes(URL.parse(url)?.hostname ?? "");

/**
 * Returns the address of the local Supabase, and stops if it or Docker is on another computer.
 * The app uses the shell's own variables before the file, so check them the same way. Keep the file out of
 * `process.env`: `start` replaces the file, and old values there would win over the new ones.
 */
function requireLocal() {
  const file = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? file.NEXT_PUBLIC_SUPABASE_URL;
  if (url && !isLocal(url)) {
    stop(`Refused: NEXT_PUBLIC_SUPABASE_URL is ${url}, which is not on this computer. Nothing was changed.`);
  }
  const context = ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"];
  const docker = process.env.DOCKER_HOST || (spawnSync("docker", context, { encoding: "utf8" }).stdout ?? "").trim();
  if (docker && !/^(unix|npipe):/.test(docker) && !isLocal(docker)) {
    stop(`Refused: Docker is at ${docker}, which is not on this computer. Nothing was changed.`);
  }
  return url;
}

/** Next.js allows one `next dev` per folder. Find it before the database is emptied. */
function requireNoDevServer() {
  let server: { pid?: number; port?: number } = {};
  try {
    server = JSON.parse(readFileSync(join(".next", "dev", "lock"), "utf8"));
  } catch {
    return;
  }
  if (server.pid && alive(server.pid)) {
    stop(`\`next dev\` already runs in this folder on port ${server.port}. Ask its owner to stop it. Nothing was changed.`);
  }
}

function containers() {
  const result = spawnSync("docker", ["ps", "--filter", "name=_payledge", "--format", "{{.Names}}"], { encoding: "utf8" });
  if (result.status !== 0) stop("Docker does not answer. Start Docker, then try again.");
  return result.stdout.split("\n").filter(Boolean);
}

const answers = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(30_000) }).then((response) => response.ok, () => false);

const portInUse = (number: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(number, "localhost");
    socket.once("connect", () => resolve(true)).once("error", () => resolve(false));
    socket.once("connect", () => socket.destroy());
  });

function alive(pid: number) {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** Stops the server and its children, also when only a child is left. Returns false if the port stays in use. */
async function stopServer({ pid, port }: Run) {
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    // With the port free, the number may now belong to another program.
    if (!pid || !(await portInUse(port))) return true;
    try {
      if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"]);
      else process.kill(-pid, signal);
    } catch {
      // Already stopped.
    }
    for (let i = 0; i < 25 && (await portInUse(port)); i++) await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return !(await portInUse(port));
}

function query(sql: string) {
  // A check can't change the data that it proves: this user may only read. "postgres" is its password on every
  // local Supabase. The first line is a comment, so psql never runs its own commands, such as `\!`.
  const env = ["-e", "PGPASSWORD=postgres", "-e", "PGOPTIONS=-c default_transaction_read_only=on"];
  const login = ["-h", "127.0.0.1", "-U", "supabase_read_only_user", "-d", "postgres"];
  const command = ["exec", ...env, "supabase_db_payledge", "psql", ...login, "-v", "ON_ERROR_STOP=1", "-c", `--\n${sql}`];
  return spawnSync("docker", command, { encoding: "utf8" });
}

async function start() {
  requireLocal();
  requireNoDevServer();
  if (readRun()) stop("A run already exists. Use `clean` first.");
  if (await portInUse(port)) stop(`Port ${port} is in use. Stop that server, or set VERIFY_PORT to another number.`);

  // Save the run first, so `clean` works after a failure or Ctrl+C at any point.
  const evidence = join(folder, new Date().toISOString().slice(0, 19).replaceAll(":", "-"));
  const run: Run = { port, evidence, startedSupabase: containers().length === 0 };
  mkdirSync(evidence, { recursive: true });
  writeFileSync(runFile, JSON.stringify(run));
  try {
    execSync("npm run -s db:start", { stdio: ["ignore", "ignore", "inherit"] });
    execSync("npm run -s db:reset", { stdio: ["ignore", "ignore", "inherit"] });
  } catch {
    stop("The local database did not start. The reason is above. Run `clean`, fix it, then `start`.");
  }

  const log = openSync(join(evidence, "server.log"), "a");
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(port)], {
    detached: true,
    stdio: ["ignore", log, log],
    windowsHide: true,
    env: { ...process.env, NODE_ENV: "development" },
  });
  server.unref();
  closeSync(log);
  writeFileSync(runFile, JSON.stringify({ ...run, pid: server.pid } satisfies Run));

  const until = Date.now() + 90_000;
  while (!(await answers(`http://localhost:${port}/`))) {
    if (!alive(server.pid!) || Date.now() > until) {
      console.error(readFileSync(join(evidence, "server.log"), "utf8").slice(-2000));
      stop("The app did not start. The end of its log is above. Run `clean`, fix it, then `start`.");
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  console.log(`ready     http://localhost:${port}\nmail      http://127.0.0.1:54324\nevidence  ${evidence}`);
}

async function doctor() {
  const url = requireLocal();
  const run = readRun();
  const checks: [string, boolean][] = [
    ["server from this run", run?.pid !== undefined && alive(run.pid)],
    ["home page", run !== null && (await answers(`http://localhost:${run.port}/`))],
    ["database", query("select 1").status === 0],
    ["login", await answers(`${url}/auth/v1/health`)],
    ["photo storage", await answers(`${url}/storage/v1/status`)],
    ["mailbox", await answers("http://127.0.0.1:54324/")],
  ];
  for (const [name, ok] of checks) console.log(`${ok ? "ok    " : "FAILED"}  ${name}`);
  if (checks.some(([, ok]) => !ok)) stop("\nRun `clean`, then `start`.");
}

function sql(text: string | undefined) {
  if (!text) stop('Give a query: npm run verify sql "select 1"');
  requireLocal();
  const result = query(text);
  process.stdout.write(result.stdout ?? "");
  if (result.status !== 0) stop(result.stderr || "The database does not answer. Run `doctor`.");
}

async function clean() {
  const run = readRun();
  if (!run) return console.log("Nothing to clean.");
  const stopped = await stopServer(run);
  if (run.startedSupabase) {
    try {
      execSync("npm run -s db:stop", { stdio: ["ignore", "ignore", "inherit"] });
    } catch {
      stop("Supabase did not stop. The reason is above. Fix it, then run `clean` again.");
    }
  }
  rmSync(runFile);
  if (!stopped) stop(`Port ${run.port} is still in use by a program that this run can't stop.`);
  console.log(`Stopped the server${run.startedSupabase ? " and Supabase" : ". Supabase was already running, so it stays on"}.`);
  console.log(`evidence  ${run.evidence}`);
}

if (!Number.isInteger(port) || port < 1 || port > 65535) stop("VERIFY_PORT must be a number from 1 to 65535.");
const [command, argument] = process.argv.slice(2);
if (command === "start") await start();
else if (command === "doctor") await doctor();
else if (command === "sql") sql(argument);
else if (command === "clean") await clean();
else stop('Use: npm run verify start | doctor | sql "<query>" | clean');
