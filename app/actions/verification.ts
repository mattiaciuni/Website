"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { verifyDiscordUser } from "@/lib/verification";
import { rateLimit } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

export async function verifyNowAction() {
  const user = await assertUser();

  const limit = rateLimit(`verify:${user.id}`, 3, 60_000);
  if (!limit.ok) {
    redirect("/dashboard?verifica=attendi");
  }

  const result = await verifyDiscordUser({ id: user.id, discordId: user.discordId });

  await logAudit({
    actorId: user.id,
    action: "discord_verification",
    entityType: "user",
    entityId: user.id,
    meta: { status: result.status },
  });

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/whitelist");

  if (result.status === "VERIFIED") redirect("/dashboard?verifica=ok");
  redirect(`/dashboard?verifica=${result.status.toLowerCase()}`);
}
