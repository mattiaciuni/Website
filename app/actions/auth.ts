"use server";

import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import {
  createSession,
  destroySession,
  safeNextPath,
  syncUserRoles,
  touchLogin,
} from "@/lib/auth";
import { logAudit } from "@/lib/audit";

const DEV_DISCORD_ID = "100000000000000001";

export async function logoutAction() {
  await destroySession();
  redirect("/");
}

export async function devLoginAction(formData: FormData) {
  if (!config.devLoginEnabled) {
    redirect("/login?errore=dev_disabilitato");
  }

  const next = safeNextPath(String(formData.get("next") || "/dashboard"));

  let user = await prisma.user.findUnique({ where: { discordId: DEV_DISCORD_ID } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        discordId: DEV_DISCORD_ID,
        username: "dev_founder",
        globalName: "Dev Founder",
        avatar: null,
        email: "dev@riverside.local",
        verificationStatus: "VERIFIED",
        verificationMessage: "Account di sviluppo — verifica simulata solo in locale.",
        verifiedAt: new Date(),
        discordRoles: JSON.stringify([]),
      },
    });
    await prisma.userProfile.create({
      data: {
        userId: user.id,
        firstName: "Dev",
        lastName: "Founder",
        nationality: "Italiana",
        rpExperienceHours: 500,
        motivation: "Account creato per testare il portale in ambiente locale.",
      },
    });
  }

  await syncUserRoles(user.id, user.discordId);
  await touchLogin(user.id);
  await createSession(user.id);
  await logAudit({
    actorId: user.id,
    action: "dev_login",
    entityType: "user",
    entityId: user.id,
  });

  redirect(next);
}
