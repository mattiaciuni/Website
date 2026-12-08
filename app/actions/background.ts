"use server";

import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import {
  missingBackgroundFields,
  normalizeBackground,
  type BackgroundData,
} from "@/lib/validation";
import { createNotification, dispatchEvent, staffEmbed, COLORS, adminLink } from "@/lib/notify";

const EDITABLE = ["DRAFT", "REJECTED", "CHANGES_REQUESTED"];

async function currentBackground(userId: string) {
  return prisma.background.findFirst({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }],
  });
}

export async function saveBackgroundDraft(input: BackgroundData) {
  const user = await assertUser();
  const background = await currentBackground(user.id);

  if (background && !EDITABLE.includes(background.status)) {
    return { ok: false as const, error: "Il background è in valutazione e non può essere modificato." };
  }

  const data = normalizeBackground(input);
  const payload = JSON.stringify(data);

  if (background) {
    await prisma.background.update({
      where: { id: background.id },
      data: { data: payload },
    });
  } else {
    await prisma.background.create({
      data: { userId: user.id, data: payload, status: "DRAFT" },
    });
  }

  return { ok: true as const, savedAt: new Date().toISOString() };
}

export async function submitBackground(input: BackgroundData) {
  const user = await assertUser();

  if (user.verificationStatus !== "VERIFIED") {
    return {
      ok: false as const,
      error: "Devi completare la verifica Discord prima di inviare il background.",
    };
  }

  const background = await currentBackground(user.id);
  if (background && !EDITABLE.includes(background.status)) {
    return { ok: false as const, error: "Il background è già stato inviato o approvato." };
  }

  const data = normalizeBackground(input);
  const missing = missingBackgroundFields(data);
  if (missing.length > 0) {
    return {
      ok: false as const,
      error: `Completa tutti i campi obbligatori. Mancano: ${missing.slice(0, 6).join(", ")}${
        missing.length > 6 ? ` e altri ${missing.length - 6}` : ""
      }.`,
    };
  }

  const payload = JSON.stringify(data);
  const characterName = data.character.name?.trim() || "Personaggio senza nome";
  const version = background ? (background.status === "DRAFT" ? background.version : background.version + 1) : 1;

  let backgroundId: string;

  if (background) {
    const updated = await prisma.background.update({
      where: { id: background.id },
      data: {
        data: payload,
        status: "SUBMITTED",
        submittedAt: new Date(),
        reviewedAt: null,
        reviewedById: null,
        reviewNotes: null,
        version,
      },
    });
    backgroundId = updated.id;
  } else {
    const created = await prisma.background.create({
      data: {
        userId: user.id,
        data: payload,
        status: "SUBMITTED",
        submittedAt: new Date(),
        version: 1,
      },
    });
    backgroundId = created.id;
  }

  await prisma.backgroundRevision.create({
    data: {
      backgroundId,
      snapshot: payload,
      note: `Invio versione ${version}`,
      createdById: user.id,
    },
  });

  await createNotification({
    userId: user.id,
    type: "background_submitted",
    title: "Background inviato",
    body: `Il background di ${characterName} è stato inviato ed è in attesa di valutazione.`,
    link: "/dashboard/background",
  });

  await dispatchEvent({
    staff: {
      channel: "whitelist",
      event: "background_submitted",
      reference: backgroundId,
      embed: staffEmbed({
        title: "Nuovo background inviato",
        description: `**${characterName}** ha inviato il background (versione ${version}).`,
        color: COLORS.brand,
        url: adminLink(`/admin/background/${backgroundId}`),
        fields: [
          { name: "Candidato", value: `\`${user.username}\``, inline: true },
          { name: "Discord ID", value: `\`${user.discordId}\``, inline: true },
          { name: "Versione", value: `v${version}`, inline: true },
        ],
      }),
    },
  });

  await logAudit({
    actorId: user.id,
    action: "background_submitted",
    entityType: "background",
    entityId: backgroundId,
    meta: { version },
  });

  revalidatePath("/dashboard/background");
  revalidatePath("/dashboard");
  revalidatePath("/admin/background");
  return { ok: true as const };
}
