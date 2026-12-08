import type { ApplicationStatus } from "@prisma/client";
import { db } from "../lib/db";
import { RECRUITMENT_BANDI } from "../lib/recruitment";

type Reviewer = { discordId: string; tag: string; roleIds: readonly string[] };

export function isRecruitmentBando(key: string) {
  return RECRUITMENT_BANDI.some((bando) => bando.key === key);
}

export async function reviewRecruitment(
  applicationId: string,
  status: ApplicationStatus,
  reviewer: Reviewer,
  options: { notes?: string | null; pendingOnly?: boolean } = {},
) {
  return db.$transaction(async (tx) => {
    const application = await tx.application.findUnique({
      where: { id: applicationId }, include: { member: { select: { discordId: true } } },
    });
    if (!application || !isRecruitmentBando(application.type)) throw new Error("Candidatura non trovata.");
    const config = await tx.bandoConfig.findUnique({ where: { key: application.type }, select: { roleIds: true } });
    const targetId = application.discordId ?? application.member?.discordId;
    if (!config?.roleIds.some((id) => reviewer.roleIds.includes(id)) || reviewer.discordId === targetId) {
      throw new Error("Serve il ruolo responsabile di questo bando. Non puoi valutare la tua candidatura.");
    }
    if (status === "APPROVED" && !targetId) throw new Error("Collega il Discord ID del candidato prima di approvare.");
    if (application.status === status || (options.pendingOnly && application.status !== "PENDING")) {
      throw new Error("La candidatura ha già questo stato o è già stata valutata.");
    }
    const reviewedAt = new Date();
    const changed = await tx.application.updateMany({
      where: { id: application.id, status: application.status, reviewedAt: application.reviewedAt },
      data: { status, reviewedByTag: reviewer.tag, reviewedAt, reviewNotes: options.notes ?? application.reviewNotes },
    });
    if (!changed.count) throw new Error("La candidatura è stata aggiornata da un altro operatore.");
    await tx.botCommand.create({ data: {
      type: "SYNC_RECRUITMENT_OUTCOME", createdBy: reviewer.discordId,
      payload: { applicationId: application.id, status, reviewedAt: reviewedAt.toISOString() },
    } });
    return application;
  });
}

export async function fetchRecruitmentReviewer(discordId: string | null, tag: string) {
  const guildId = process.env.DISCORD_GUILD_ID;
  const token = process.env.DISCORD_TOKEN;
  if (!guildId || !token || !discordId || !/^\d{17,20}$/.test(discordId)) throw new Error("Account Discord del revisore non collegato.");
  const result = await fetch(`https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`, {
    cache: "no-store", signal: AbortSignal.timeout(3500), headers: { Authorization: `Bot ${token}` },
  });
  if (!result.ok) throw new Error("Non è stato possibile verificare i ruoli Discord del revisore.");
  const data = await result.json() as { roles: string[] };
  return { discordId, tag, roleIds: data.roles };
}
