// Run from apps/api with: node tests/run-postgres-integration.mjs
// Creates a new local PostgreSQL cluster; never connects to DATABASE_URL.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const bin = process.env.PMS_TEST_POSTGRES_BIN ?? "C:\\Program Files\\PostgreSQL\\19\\bin";
const exe = name => path.join(bin, process.platform === "win32" ? `${name}.exe` : name);
const tempRoot = fs.realpathSync(os.tmpdir());
const directory = fs.mkdtempSync(path.join(tempRoot, "pms-integration-"));
const data = path.join(directory, "data");
const secretFile = path.join(directory, "password.txt");
const password = randomBytes(24).toString("hex");
let started = false;
let failed = false;
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding: "utf8", ...options });
  if (result.status !== 0) throw new Error(`${command} failed (${result.status}): ${result.stderr || result.stdout || result.error}`);
  return result;
}
try {
  const port = await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => { const value = server.address().port; server.close(() => resolve(value)); });
  });
  fs.writeFileSync(secretFile, `${password}\n`, { mode: 0o600 });
  run(exe("initdb"), ["-D", data, "-U", "pms_test", "--auth=scram-sha-256", "--pwfile", secretFile, "--no-instructions"]);
  // The Windows server process inherits stdout/stderr from pg_ctl. Do not pipe
  // those handles, or spawnSync waits for the long-running server to close them.
  run(exe("pg_ctl"), ["-D", data, "-l", path.join(directory, "postgres.log"), "-o", `-p ${port} -h 127.0.0.1`, "-w", "start"], {stdio:"ignore"});
  started = true;
  const testFile = fileURLToPath(new URL("./opening-stock.integration.test.ts", import.meta.url));
  const result = spawnSync(process.execPath, ["--import", "tsx", "--test", testFile], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: `postgresql://pms_test:${password}@127.0.0.1:${port}/postgres`, PMS_ISOLATED_INTEGRATION: "1" },
  });
  if (result.status !== 0) failed = true;
} catch (error) {
  console.error(error.message);
  failed = true;
} finally {
  if (started) {
    try { run(exe("pg_ctl"), ["-D", data, "-m", "fast", "-w", "stop"]); }
    catch (error) { console.error(`Could not stop disposable database; retained ${directory}: ${error.message}`); failed = true; started = true; }
    if (!failed || !fs.existsSync(path.join(data, "postmaster.pid"))) started = false;
  }
  // Only remove the exact directory this process just created under the OS temp root.
  const absolute = path.resolve(directory);
  if (!started && path.dirname(absolute) === tempRoot && path.basename(absolute).startsWith("pms-integration-")) {
    fs.rmSync(absolute, { recursive: true, force: true });
  }
}
if (failed) process.exitCode = 1;
