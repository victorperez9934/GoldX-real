import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverDir = path.join(rootDir, "server");

const [nodeMajor] = process.versions.node.split(".").map(Number);
if (nodeMajor < 18) {
  console.error(`Node.js ${process.versions.node} is too old. Use Node.js 18 or newer.`);
  process.exit(1);
}

loadEnv(path.join(rootDir, ".env"));

const port = databasePort(process.env.DATABASE_URL);
let postgres = null;
let apps = null;
let stopping = false;

const alreadyRunning = await canConnect(port);
if (!alreadyRunning) {
  postgres = new EmbeddedPostgres({
    databaseDir: path.join(serverDir, ".pg-data"),
    user: "goldx",
    password: "goldx",
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
  });

  if (!fs.existsSync(path.join(serverDir, ".pg-data", "PG_VERSION"))) {
    await postgres.initialise();
  }

  await postgres.start();
  const client = postgres.getPgClient();
  await client.connect();
  const existing = await client.query("SELECT 1 FROM pg_database WHERE datname = 'goldx'");
  if (existing.rowCount === 0) {
    await client.query("CREATE DATABASE goldx");
  }
  await client.end();
  console.log(`PostgreSQL is ready on 127.0.0.1:${port}, database goldx`);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

try {
  await run(bin("prisma"), ["migrate", "deploy"], serverDir);
  await run(bin("tsx"), ["prisma/seed.ts"], serverDir);

  apps = spawn(bin("concurrently"), ["-k", "-n", "server,client", "-c", "blue,green", "npm run dev -w server", "npm run dev -w client"], {
    cwd: rootDir,
    stdio: "inherit",
    env: process.env,
  });

  const code = await new Promise((resolve) => {
    apps.on("exit", (exitCode) => resolve(exitCode ?? 1));
  });
  await stopDatabase();
  process.exitCode = code;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stopDatabase();
  process.exitCode = 1;
}

function bin(name) {
  return path.join(rootDir, "node_modules", ".bin", name);
}

function loadEnv(file) {
  if (!fs.existsSync(file)) {
    return;
  }

  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }

    const separator = trimmed.indexOf("=");
    if (separator === -1) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function databasePort(value) {
  if (!value) {
    return 5432;
  }

  try {
    const parsed = new URL(value);
    return Number(parsed.port || 5432);
  } catch {
    return 5432;
  }
}

function canConnect(targetPort) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: targetPort });
    const finish = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };

    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.setTimeout(400, () => finish(false));
  });
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit", env: process.env });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${path.basename(command)} ${args.join(" ")} exited with code ${code ?? 1}`));
    });
  });
}

async function shutdown(signal) {
  if (stopping) {
    return;
  }
  stopping = true;
  if (apps && apps.exitCode === null) {
    apps.kill(signal);
  }
  await stopDatabase();
  process.exitCode = 0;
}

async function stopDatabase() {
  if (!postgres) {
    return;
  }
  const started = postgres;
  postgres = null;
  await started.stop();
}
