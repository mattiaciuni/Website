"use server";

import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { tenderBaseSchema } from "@/lib/validation";
import { isTenderOpen, tenderAvailability } from "@/lib/tenders";
import { nextApplicationNumber } from "@/lib/references";
import { createNotification, dispatchEvent, staffEmbed, COLORS, adminLink } from "@/lib/notify";

const LOCKED = ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"];
const EDITABLE = ["DRAFT", "REJECTED", "CHANGES_REQUESTED"];

type DraftInput = {
  base: Record<string, string>;
  answers: Record<string, string>;
  attachments?: { url: string; name: string; size: number }[];
};

function clean(value: string | undefined) {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function intOrNull(value: string | undefined) {
  const n = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function safeAttachments(input: DraftInput["attachments"]) {
  if (!Array.isArray(input)) return "[]";
  return JSON.stringify(
    input
      .filter((f) => typeof f?.url === "string" && f.url.startsWith("/api/files/"))
      .slice(0, 5)
      .map((f) => ({
        url: f.url.slice(0, 200),
        name: String(f.name ?? "allegato").slice(0, 120),
        size: Number(f.size) || 0,
      }))
  );
}

function baseData(base: Record<string, string>) {
  return {
    icName: clean(base.icName),
    icSurname: clean(base.icSurname),
    oocName: clean(base.oocName),
    steamHex: clean(base.steamHex),
    steamId: clean(base.steamId),
    age: intOrNull(base.age),
    rpHours: intOrNull(base.rpHours),
    previousExperience: clean(base.previousExperience),
    availability: clean(base.availability),
    motivation: clean(base.motivation),
    skills: clean(base.skills),
  };
}

async function getContext(slug: string) {
  const tender = await prisma.tender.findUnique({
    where: { slug },
    include: { questions: { orderBy: { order: "asc" } } },
  });
  if (!tender) throw new Error("Bando non trovato.");
  return tender;
}

export async function saveTenderDraft(slug: string, input: DraftInput) {
  const user = await assertUser();
  const tender = await getContext(slug);

  const existing = await prisma.tenderApplication.findUnique({
    where: { tenderId_userId: { tenderId: tender.id, userId: user.id } },
  });

  if (existing && !EDITABLE.includes(existing.status)) {
    return { ok: false as const, error: "La candidatura è in valutazione e non può essere modificata." };
  }

  const data = baseData(input.base ?? {});
  const answers = input.answers ?? {};
  const attachments = safeAttachments(input.attachments);

  let applicationId = existing?.id;

  if (existing) {
    await prisma.tenderApplication.update({
      where: { id: existing.id },
      data: { ...data, attachments },
    });
  } else {
    const applicationNumber = await nextApplicationNumber("tender");
    const created = await prisma.tenderApplication.create({
      data: {
        ...data,
        attachments,
        applicationNumber,
        tenderId: tender.id,
        userId: user.id,
        discordId: user.discordId,
        discordUsername: user.username,
        status: "DRAFT",
      },
    });
    applicationId = created.id;
  }

  if (!applicationId) throw new Error("Impossibile salvare la bozza.");

  const operations = tender.questions
    .filter((q) => (answers[q.id] ?? "").trim().length > 0)
    .map((q, index) =>
      prisma.tenderAnswer.upsert({
        where: { id: `${applicationId}-${q.id}` },
        update: {
          answer: String(answers[q.id]).slice(0, 8000),
          order: index,
          questionLabel: q.label,
          fieldType: q.fieldType,
        },
        create: {
          id: `${applicationId}-${q.id}`,
          applicationId,
          questionId: q.id,
          questionLabel: q.label,
          fieldType: q.fieldType,
          answer: String(answers[q.id]).slice(0, 8000),
          order: index,
        },
      })
    );

  await prisma.$transaction(operations);

  return { ok: true as const, savedAt: new Date().toISOString() };
}

export async function submitTender(slug: string, input: DraftInput) {
  const user = await assertUser();
  const tender = await getContext(slug);

  if (user.verificationStatus !== "VERIFIED") {
    return { ok: false as const, error: "Completa la verifica Discord prima di candidarti." };
  }

  if (!isTenderOpen(tender)) {
    return { ok: false as const, error: "Questo bando non è più aperto." };
  }

  const approvedCount = await prisma.tenderApplication.count({
    where: { tenderId: tender.id, status: "APPROVED" },
  });
  const { full } = tenderAvailability(tender.slots, approvedCount);
  if (full) {
    return { ok: false as const, error: "I posti disponibili per questo bando sono esauriti." };
  }

  const existing = await prisma.tenderApplication.findUnique({
    where: { tenderId_userId: { tenderId: tender.id, userId: user.id } },
  });
  if (existing && !EDITABLE.includes(existing.status)) {
    return { ok: false as const, error: "Hai già inviato una candidatura per questo bando." };
  }

  const base = input.base ?? {};
  const parsed = tenderBaseSchema.safeParse(base);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Controlla i dati inseriti." };
  }

  const steamHexTaken = await prisma.user.findFirst({
    where: { steamHex: parsed.data.steamHex, id: { not: user.id } },
    select: { id: true },
  });
  if (steamHexTaken) {
    return { ok: false as const, error: "Lo Steam Hex indicato è già collegato a un altro account." };
  }

  const answers = input.answers ?? {};
  const missing = tender.questions.filter(
    (q) => q.required && (answers[q.id] ?? "").trim().length < 2
  );
  if (missing.length > 0) {
    return {
      ok: false as const,
      error: `Rispondi alle domande obbligatorie. Mancano: ${missing
        .slice(0, 4)
        .map((q) => q.label)
        .join(", ")}${missing.length > 4 ? ` e altre ${missing.length - 4}` : ""}.`,
    };
  }

  const data = baseData(base);
  const attachments = safeAttachments(input.attachments);
  let applicationId: string;
  let applicationNumber: string;

  if (existing) {
    applicationNumber = existing.applicationNumber;
    const updated = await prisma.tenderApplication.update({
      where: { id: existing.id },
      data: {
        ...data,
        attachments,
        status: "SUBMITTED",
        submittedAt: new Date(),
        decidedAt: null,
        reviewNotes: null,
        assignedReviewerId: null,
        discordId: user.discordId,
        discordUsername: user.username,
      },
    });
    applicationId = updated.id;
  } else {
    applicationNumber = await nextApplicationNumber("tender");
    const created = await prisma.tenderApplication.create({
      data: {
        ...data,
        attachments,
        applicationNumber,
        tenderId: tender.id,
        userId: user.id,
        discordId: user.discordId,
        discordUsername: user.username,
        status: "SUBMITTED",
        submittedAt: new Date(),
      },
    });
    applicationId = created.id;
  }

  const answerOperations = tender.questions.map((q, index) =>
    prisma.tenderAnswer.upsert({
      where: { id: `${applicationId}-${q.id}` },
      update: {
        answer: String(answers[q.id] ?? "").slice(0, 8000),
        order: index,
        questionLabel: q.label,
        fieldType: q.fieldType,
      },
      create: {
        id: `${applicationId}-${q.id}`,
        applicationId,
        questionId: q.id,
        questionLabel: q.label,
        fieldType: q.fieldType,
        answer: String(answers[q.id] ?? "").slice(0, 8000),
        order: index,
      },
    })
  );

  await prisma.$transaction([
    ...answerOperations,
    prisma.user.update({
      where: { id: user.id },
      data: { steamHex: parsed.data.steamHex, steamId: parsed.data.steamId ?? null },
    }),
  ]);

  await createNotification({
    userId: user.id,
    type: "tender_submitted",
    title: `Candidatura inviata — ${tender.name}`,
    body: `La candidatura ${applicationNumber} è stata inviata ed è in attesa di valutazione.`,
    link: `/dashboard/candidature/${tender.slug}`,
  });

  await dispatchEvent({
    staff: {
      channel: "applications",
      event: "tender_submitted",
      reference: applicationNumber,
      embed: staffEmbed({
        title: `Nuova candidatura — ${tender.name}`,
        description: `**${data.icName ?? user.username} ${data.icSurname ?? ""}** si è candidato per **${tender.name}**.`,
        color: COLORS.brand,
        url: adminLink(`/admin/candidature/${applicationId}`),
        fields: [
          { name: "Numero", value: `\`${applicationNumber}\``, inline: true },
          { name: "Categoria", value: tender.category, inline: true },
          { name: "Discord", value: `\`${user.username}\``, inline: true },
          { name: "Ore RP", value: String(data.rpHours ?? 0), inline: true },
          { name: "Steam Hex", value: `\`${data.steamHex ?? "—"}\``, inline: true },
          { name: "Posti", value: `${approvedCount}/${tender.slots}`, inline: true },
        ],
      }),
    },
  });

  await logAudit({
    actorId: user.id,
    action: "tender_submitted",
    entityType: "tender_application",
    entityId: applicationId,
    meta: { applicationNumber, tender: tender.slug },
  });

  revalidatePath("/dashboard/candidature");
  revalidatePath(`/dashboard/candidature/${tender.slug}`);
  revalidatePath("/dashboard");
  revalidatePath("/admin/candidature");
  return { ok: true as const };
}
