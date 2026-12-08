import "dotenv/config";
import { db } from "../src/lib/db";
import { RECRUITMENT_BANDI } from "../src/lib/recruitment";

async function main() {
  for (const [index, bando] of RECRUITMENT_BANDI.entries()) {
    const existing = await db.bandoConfig.findUnique({ where: { key: bando.key } });
    const data = {
      label: bando.label, emoji: bando.emoji, title: bando.title, description: bando.description,
      questions: bando.questions, enabled: true, grantRoleIds: [...bando.grantRoleIds],
    };
    await db.bandoConfig.upsert({
      where: { key: bando.key },
      create: {
        ...data, key: bando.key, roleIds: [bando.reviewRoleId],
        destinationChannelId: bando.destinationChannelId, position: 100 + index,
      },
      update: {
        ...data,
        roleIds: existing?.roleIds.length ? existing.roleIds : [bando.reviewRoleId],
        destinationChannelId: existing?.destinationChannelId ?? bando.destinationChannelId,
      },
    });
    console.log(`${bando.label}: ${bando.questions.length} domande`);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Configurazione bandi non completata.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
