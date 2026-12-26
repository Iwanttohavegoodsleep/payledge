import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { type TestContext, test } from "node:test";
import { pathToFileURL } from "node:url";

const script = resolve(".claude/skills/verify-payledge/scripts/verify.mts");
const tsx = pathToFileURL(createRequire(script).resolve("tsx")).href;
const runFile = join(".playwright-mcp", "verify", "run.json");
const posixOnly = { skip: process.platform === "win32" && "uses process groups and shell stand-ins" };

/** Runs the script in an empty folder, so the tests never touch a real run. */
function setUp(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), "payledge-"));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const write = (file: string, text: string) => {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  };
  const verify = (command: string, env: Record<string, string | undefined> = {}) =>
    spawnSync(process.execPath, ["--import", tsx, script, command], {
      cwd: folder,
      encoding: "utf8",
      env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: undefined, ...env },
    });
  return { folder, write, verify };
}

async function freePort() {
  const server = createServer().listen(0, "localhost");
  await new Promise((done) => server.once("listening", done));
  const { port } = server.address() as { port: number };
  await new Promise((done) => server.close(done));
  return port;
}

/** Stand-ins for Docker (no container runs), npm and Next.js. */
function standIns({ folder, write }: ReturnType<typeof setUp>, npm: string) {
  write("bin/docker", "#!/bin/sh\nexit 0\n");
  write("bin/npm", `#!/bin/sh\necho "$3" >> npm.log\n${npm}\n`);
  for (const name of ["docker", "npm"]) chmodSync(join(folder, "bin", name), 0o755);
  write(
    "node_modules/next/dist/bin/next",
    `require("fs").writeFileSync("next-env.json", JSON.stringify(process.env));
     require("http").createServer((_, res) => res.end("ok")).listen(Number(process.argv[4]), "localhost");`,
  );
  return { PATH: `${join(folder, "bin")}${delimiter}${process.env.PATH}`, DOCKER_HOST: "" };
}

for (const command of ["start", "doctor"]) {
  test(`verify ${command} refuses a database or a Docker that is not on this computer`, (t) => {
    const { verify, write } = setUp(t);
    for (const env of [
      { NEXT_PUBLIC_SUPABASE_URL: "https://localhost.example.com" },
      { DOCKER_HOST: "ssh://server.example.com" },
      { DOCKER_HOST: "tcp://localhost.example.com:2375" },
    ]) {
      const result = verify(command, env);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^Refused: /);
    }
    write(".env.development.local", "NEXT_PUBLIC_SUPABASE_URL=https://db.example.com");
    assert.match(verify(command).stderr, /^Refused: /);
  });
}

test("a wrong port and a damaged run file give a clear message", (t) => {
  const { verify, write } = setUp(t);
  assert.match(verify("start", { VERIFY_PORT: "abc" }).stderr, /^VERIFY_PORT must be/);
  write(runFile, "{bad");
  assert.match(verify("clean").stderr, /^\S+run\.json is damaged/);
});

test("start leaves a running next dev and the database alone", (t) => {
  const { verify, write } = setUp(t);
  write(".next/dev/lock", JSON.stringify({ pid: process.pid, port: 3000 }));
  assert.match(verify("start", { DOCKER_HOST: "" }).stderr, /already runs in this folder on port 3000/);
});

test("clean leaves another program alone when it got the old process number", async (t) => {
  const { folder, verify, write } = setUp(t);
  const other = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { detached: true, stdio: "ignore" });
  t.after(() => other.kill());
  write(runFile, JSON.stringify({ pid: other.pid, port: await freePort(), evidence: "x", startedSupabase: false }));
  assert.equal(verify("clean").status, 0);
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(other.signalCode, null);
  assert.equal(existsSync(join(folder, runFile)), false);
});

test("clean stops Supabase after a start that failed halfway", posixOnly, async (t) => {
  const place = setUp(t);
  const env = { ...standIns(place, '[ "$3" != db:reset ]'), VERIFY_PORT: String(await freePort()) };
  assert.equal(place.verify("start", env).status, 1);
  assert.equal(place.verify("clean", env).status, 0);
  assert.equal(readFileSync(join(place.folder, "npm.log"), "utf8"), "db:start\ndb:reset\ndb:stop\n");
});

test("start gives the app the new keys, and clean stops a server that lost its parent", posixOnly, async (t) => {
  const place = setUp(t);
  const port = await freePort();
  const env = { ...standIns(place, "exit 0"), VERIFY_PORT: String(port), NODE_ENV: "production" };
  place.write(".env.development.local", "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:1\nOLD_KEY=old\n");
  // The real `next` also starts the server in a child.
  const next = join(place.folder, "node_modules/next/dist/bin/next");
  writeFileSync(join(place.folder, "server.js"), readFileSync(next));
  writeFileSync(next, `require("child_process").spawn(process.execPath, ["server.js", "", "", process.argv[4]]);`);
  const started = place.verify("start", env);
  assert.equal(started.status, 0, started.stderr);
  const { pid } = JSON.parse(readFileSync(join(place.folder, runFile), "utf8"));
  t.after(() => spawnSync("kill", ["-9", "--", `-${pid}`]));

  const app = JSON.parse(readFileSync(join(place.folder, "next-env.json"), "utf8"));
  assert.equal(app.OLD_KEY, undefined);
  assert.equal(app.NODE_ENV, "development");

  process.kill(pid, "SIGKILL");
  assert.equal((await fetch(`http://localhost:${port}`)).status, 200);
  assert.equal(place.verify("clean", env).status, 0);
  await assert.rejects(fetch(`http://localhost:${port}`));
});
