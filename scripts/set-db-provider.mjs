import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const provider = process.argv[2];
if (!["sqlite", "postgresql"].includes(provider)) {
  console.error("Uso: node scripts/set-db-provider.mjs <sqlite|postgresql>");
  process.exit(1);
}

const schemaPath = resolve("prisma/schema.prisma");
const schema = readFileSync(schemaPath, "utf8");
const updated = schema.replace(/provider = "(sqlite|postgresql)"/, `provider = "${provider}"`);
writeFileSync(schemaPath, updated);

const envPath = resolve(".env");
try {
  const env = readFileSync(envPath, "utf8");
  const nextEnv = env
    .replace(/DATABASE_PROVIDER=.*/g, `DATABASE_PROVIDER=${provider}`)
    .replace(
      /^DATABASE_URL=.*$/m,
      provider === "postgresql"
        ? 'DATABASE_URL="postgresql://riverside:riverside@localhost:5432/riverside?schema=public"'
        : 'DATABASE_URL="file:./dev.db"'
    );
  writeFileSync(envPath, nextEnv);
} catch {
  console.warn("File .env non trovato, aggiorna DATABASE_URL manualmente.");
}

console.log(`Provider Prisma impostato su: ${provider}`);
console.log("Esegui: npm run db:generate && npm run db:push");
