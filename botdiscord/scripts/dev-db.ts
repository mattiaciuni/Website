/**
 * Database PostgreSQL locale opzionale (Windows/macOS/Linux) per lo sviluppo.
 * Avvia un'istanza dedicata dentro .local-postgres/ sulla porta 5433.
 * In produzione usare un PostgreSQL gestito e la variabile DATABASE_URL.
 */
import { execFileSync, type StdioOptions } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

const PORT = process.env.LOCAL_PG_PORT || "5433";
const DATA_DIR = path.resolve(".local-postgres", "data");
const LOG_FILE = path.resolve(".local-postgres", "server.log");

const PLATFORM_DIR: Record<string, string> = {
  "win32-x64": "windows-x64",
  "linux-x64": "linux-x64",
  "linux-arm64": "linux-arm64",
  "darwin-x64": "darwin-x64",
  "darwin-arm64": "darwin-arm64",
};

function binDir(): string {
  const dir = PLATFORM_DIR[`${process.platform}-${process.arch}`];
  if (!dir) throw new Error(`Piattaforma non supportata: ${process.platform}-${process.arch}`);
  const bin = path.resolve("node_modules", "@embedded-postgres", dir, "native", "bin");
  if (!existsSync(bin)) {
    throw new Error(`Binari PostgreSQL non trovati in ${bin}. Esegui: npm install`);
  }
  return bin;
}

function run(bin: string, args: string[], stdio: StdioOptions = "inherit"): void {
  execFileSync(path.join(binDir(), bin), args, { stdio });
}

async function ensureDatabase(): Promise<void> {
  const admin = new PrismaClient({
    datasources: { db: { url: `postgresql://postgres@127.0.0.1:${PORT}/postgres?schema=public` } },
  });
  try {
    const existing = await admin.$queryRawUnsafe<{ datname: string }[]>(
      "SELECT datname FROM pg_database WHERE datname = 'riverside'",
    );
    if (existing.length === 0) {
      await admin.$executeRawUnsafe('CREATE DATABASE "riverside"');
      console.log("[dev-db] database riverside creato");
    } else {
      console.log("[dev-db] database riverside già presente");
    }
  } finally {
    await admin.$disconnect();
  }
}

async function main(): Promise<void> {
  mkdirSync(path.resolve(".local-postgres"), { recursive: true });
  const bin = binDir();
  if (!existsSync(path.join(DATA_DIR, "PG_VERSION"))) {
    console.log("[dev-db] inizializzazione cluster PostgreSQL locale...");
    run("initdb", ["-D", DATA_DIR, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-locale"]);
  }
  let running = true;
  try {
    run("pg_ctl", ["-D", DATA_DIR, "status"], "ignore");
  } catch {
    running = false;
  }
  if (running) {
    console.log("[dev-db] server già in esecuzione");
  } else {
    // stdio ignorato: il processo postgres resta attivo e non blocca la CLI.
    run("pg_ctl", ["-D", DATA_DIR, "-l", LOG_FILE, "-o", `-p ${PORT} -h 127.0.0.1`, "start"], "ignore");
  }
  await ensureDatabase();
  console.log(`[dev-db] pronto: postgresql://postgres@127.0.0.1:${PORT}/riverside?schema=public`);
  console.log("[dev-db] ora esegui: npm run db:push && npm run db:seed");
  void bin;
}

main().catch((error) => {
  console.error("[dev-db]", error instanceof Error ? error.message : error);
  process.exit(1);
});
