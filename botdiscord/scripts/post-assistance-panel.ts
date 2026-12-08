import { db } from "../src/lib/db";

async function main(): Promise<void> {
  const channelId = process.argv[2] ?? "1579487315074748448";

  const command = await db.botCommand.create({
    data: {
      type: "POST_ASSISTANCE_PANEL",
      payload: { channelId, actorTag: "Script · pubblicazione modulo assistenza" },
      createdBy: "script",
    },
  });
  console.log(`comando accodato: ${command.id}`);

  const deadline = Date.now() + 45_000;
  let status = "PENDING";
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const current = await db.botCommand.findUnique({ where: { id: command.id } });
    status = current?.status ?? "PENDING";
    if (status === "DONE") {
      console.log(`esito: ${current?.result}`);
      break;
    }
    if (status === "FAILED") {
      console.error(`errore: ${current?.error}`);
      process.exitCode = 1;
      break;
    }
  }
  if (status !== "DONE" && status !== "FAILED") {
    console.error(`timeout: comando ancora ${status} (il bot è attivo?)`);
    process.exitCode = 1;
  }
  await db.$disconnect();
}

void main();
