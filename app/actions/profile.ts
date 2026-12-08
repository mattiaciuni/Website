"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { profileSchema, steamHexSchema } from "@/lib/validation";
import { logAudit } from "@/lib/audit";

export async function updateProfileAction(formData: FormData) {
  const user = await assertUser();
  const raw = Object.fromEntries(formData.entries()) as Record<string, string>;

  const parsed = profileSchema.safeParse(raw);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Dati non validi.";
    redirect(`/dashboard/profilo?errore=${encodeURIComponent(message)}`);
  }

  const steamHexRaw = String(raw.steamHex || "").trim();
  let steamHex: string | null = null;
  if (steamHexRaw) {
    const steam = steamHexSchema.safeParse(steamHexRaw);
    if (!steam.success) {
      redirect(`/dashboard/profilo?errore=${encodeURIComponent(steam.error.issues[0]?.message ?? "Steam Hex non valido")}`);
    }
    steamHex = steam.data;
  }

  const steamIdRaw = String(raw.steamId || "").trim();
  if (steamIdRaw && !/^\d{17}$/.test(steamIdRaw)) {
    redirect(
      `/dashboard/profilo?errore=${encodeURIComponent("Steam ID non valido: deve contenere 17 cifre.")}`
    );
  }

  if (steamHex) {
    const taken = await prisma.user.findFirst({
      where: { steamHex, id: { not: user.id } },
      select: { id: true },
    });
    if (taken) {
      redirect(
        `/dashboard/profilo?errore=${encodeURIComponent("Questo Steam Hex è già collegato a un altro account.")}`
      );
    }
  }

  // Lo Steam Hex non può essere modificato mentre una whitelist è in valutazione.
  const activeWhitelist = await prisma.whitelistApplication.findFirst({
    where: {
      userId: user.id,
      status: { in: ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"] },
    },
    select: { id: true },
  });
  if (activeWhitelist && user.steamHex && steamHex !== user.steamHex) {
    redirect(
      `/dashboard/profilo?errore=${encodeURIComponent(
        "Non puoi modificare lo Steam Hex mentre la whitelist è in valutazione."
      )}`
    );
  }

  const data = parsed.data;

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        steamHex,
        steamId: steamIdRaw || null,
        phone: data.phone ?? null,
      },
    }),
    prisma.userProfile.upsert({
      where: { userId: user.id },
      update: {
        firstName: data.firstName ?? null,
        lastName: data.lastName ?? null,
        birthDate: data.birthDate ?? null,
        birthPlace: data.birthPlace ?? null,
        residence: data.residence ?? null,
        nationality: data.nationality ?? null,
        gender: data.gender ?? null,
        phone: data.phone ?? null,
        bio: data.bio ?? null,
        rpExperienceHours: data.rpExperienceHours,
        previousServers: data.previousServers ?? null,
        generalExperience: data.generalExperience ?? null,
        playedRoles: data.playedRoles ?? null,
        rulesKnowledge: data.rulesKnowledge ?? null,
        motivation: data.motivation ?? null,
        weeklyAvailability: data.weeklyAvailability ?? null,
      },
      create: {
        userId: user.id,
        firstName: data.firstName ?? null,
        lastName: data.lastName ?? null,
        birthDate: data.birthDate ?? null,
        birthPlace: data.birthPlace ?? null,
        residence: data.residence ?? null,
        nationality: data.nationality ?? null,
        gender: data.gender ?? null,
        phone: data.phone ?? null,
        bio: data.bio ?? null,
        rpExperienceHours: data.rpExperienceHours,
        previousServers: data.previousServers ?? null,
        generalExperience: data.generalExperience ?? null,
        playedRoles: data.playedRoles ?? null,
        rulesKnowledge: data.rulesKnowledge ?? null,
        motivation: data.motivation ?? null,
        weeklyAvailability: data.weeklyAvailability ?? null,
      },
    }),
  ]);

  await logAudit({
    actorId: user.id,
    action: "profile_update",
    entityType: "user",
    entityId: user.id,
  });

  revalidatePath("/dashboard/profilo");
  revalidatePath("/dashboard");
  redirect("/dashboard/profilo?ok=1");
}
