/**
 * Backup del database tramite pg_dump.
 * Richiede il client PostgreSQL installato (pg_dump nel PATH).
 * Uso: npm run db:backup
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[backup] DATABASE_URL non configurato");
  process.exit(1);
}

const dir = path.resolve("backups");
mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const file = path.join(dir, `riverside-${stamp}.sql`);

try {
  execFileSync("pg_dump", ["--no-owner", "--no-privileges", "--file", file, url], { stdio: "inherit" });
  console.log(`[backup] completato: ${file}`);
} catch (error) {
  console.error("[backup] pg_dump non disponibile o fallito", error instanceof Error ? error.message : error);
  process.exit(1);
}
