"use server";

import { revalidatePath } from "next/cache";
import { assertUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { whitelistBaseSchema } from "@/lib/validation";
import { gradeWhitelist } from "@/lib/whitelist";
import { nextApplicationNumber } from "@/lib/references";
import { createNotification, dispatchEvent, staffEmbed, COLORS, adminLink } from "@/lib/notify";

const LOCKED = ["SUBMITTED", "IN_REVIEW", "INTERVIEW", "APPROVED"];

type DraftInput = {
  base: Record<string, string>;
  answers: Record<string, string>;
};

function intOrNull(value: string | undefined) {
  const n = Number.parseInt(String(value ?? "").trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function clean(value: string | undefined) {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

async function latestApplication(userId: string) {
  return prisma.whitelistApplication.findFirst({
    where: { userId },
    orderBy: [{ updatedAt: "desc" }],
    include: { answers: { orderBy: { order: "asc" } } },
  });
}

async function activeQuestions() {
  return prisma.whitelistQuestion.findMany({
    where: { isActive: true },
    orderBy: { order: "asc" },
  });
}

function baseData(base: Record<string, string>) {
  return {
    icName: clean(base.icName),
    icSurname: clean(base.icSurname),
    oocName: clean(base.oocName),
    realAge: intOrNull(base.realAge),
    characterAge: intOrNull(base.characterAge),
    steamHex: clean(base.steamHex),
    steamId: clean(base.steamId),
    fivemHours: intOrNull(base.fivemHours),
    rpExperience: clean(base.rpExperience),
    previousServers: clean(base.previousServers),
    playedRoles: clean(base.playedRoles),
    motivation: clean(base.motivation),
    weeklyAvailability: clean(base.weeklyAvailability),
    notes: clean(base.notes),
  };
}

export async function saveWhitelistDraft(input: DraftInput) {
  const user = await assertUser();
  const application = await latestApplication(user.id);

  if (application && LOCKED.includes(application.status)) {
    return { ok: false as const, error: "La whitelist è in valutazione e non può essere modificata." };
  }

  const questions = await activeQuestions();
  const base = input.base ?? {};
  const answers = input.answers ?? {};
  const data = baseData(base);

  let applicationId = application?.id;

  if (application) {
    await prisma.whitelistApplication.update({
      where: { id: application.id },
      data,
    });
  } else {
    const applicationNumber = await nextApplicationNumber("whitelist");
    const created = await prisma.whitelistApplication.create({
      data: {
        ...data,
        applicationNumber,
        userId: user.id,
        discordId: user.discordId,
        discordUsername: user.username,
        status: "DRAFT",
      },
    });
    applicationId = created.id;
  }

  if (!applicationId) throw new Error("Impossibile salvare la bozza.");

  const operations = questions
    .filter((q) => (answers[q.id] ?? "").trim().length > 0)
    .map((q, index) =>
      prisma.whitelistAnswer.upsert({
        where: { id: `${applicationId}-${q.id}` },
        update: { answer: String(answers[q.id]).slice(0, 8000), order: index },
        create: {
          id: `${applicationId}-${q.id}`,
          applicationId,
          questionId: q.id,
          questionText: q.question,
          answer: String(answers[q.id]).slice(0, 8000),
          order: index,
        },
      })
    );

  await prisma.$transaction(operations);

  return { ok: true as const, savedAt: new Date().toISOString() };
}

export async function submitWhitelist(input: DraftInput) {
  const user = await assertUser();

  if (user.verificationStatus !== "VERIFIED") {
    return { ok: false as const, error: "Completa la verifica Discord prima di inviare la whitelist." };
  }

  const background = await prisma.background.findFirst({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
  });
  if (!background || !["SUBMITTED", "IN_REVIEW", "APPROVED"].includes(background.status)) {
    return {
      ok: false as const,
      error: "Devi prima inviare il background del personaggio dalla sezione Background.",
    };
  }

  const application = await latestApplication(user.id);
  if (application && LOCKED.includes(application.status)) {
    return { ok: false as const, error: "La whitelist è già stata inviata." };
  }

  const base = input.base ?? {};
  const parsed = whitelistBaseSchema.safeParse(base);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Controlla i dati inseriti.",
    };
  }

  const questions = await activeQuestions();
  if (questions.length === 0) {
    return { ok: false as const, error: "Il questionario whitelist non è disponibile." };
  }

  const answers = input.answers ?? {};
  const missing = questions.filter((q) => (answers[q.id] ?? "").trim().length < 10);
  if (missing.length > 0) {
    return {
      ok: false as const,
      error: `Rispondi a tutte le domande (minimo 10 caratteri). Mancano ${missing.length} risposte.`,
    };
  }

  const steamHexTaken = await prisma.user.findFirst({
    where: { steamHex: parsed.data.steamHex, id: { not: user.id } },
    select: { id: true },
  });
  if (steamHexTaken) {
    return { ok: false as const, error: "Lo Steam Hex indicato è già collegato a un altro account." };
  }

  const regulation = await prisma.regulation.findFirst({
    where: { isPublished: true },
    orderBy: { publishedAt: "desc" },
  });
  if (!regulation) {
    return { ok: false as const, error: "Il regolamento non è ancora pubblicato." };
  }

  const graded = gradeWhitelist(
    questions.map((q) => ({ id: q.id, question: q.question, correctAnswer: q.correctAnswer })),
    Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, String(v)]))
  );

  const data = baseData(base);
  let applicationId: string;
  let applicationNumber: string;
  let version = 1;

  if (application) {
    applicationNumber = application.applicationNumber;
    const updated = await prisma.whitelistApplication.update({
      where: { id: application.id },
      data: {
        ...data,
        status: "SUBMITTED",
        submittedAt: new Date(),
        reviewedAt: null,
        decidedAt: null,
        reviewNotes: null,
        assignedReviewerId: null,
        score: graded.score,
        maxScore: graded.maxScore,
        discordId: user.discordId,
        discordUsername: user.username,
      },
    });
    applicationId = updated.id;
  } else {
    applicationNumber = await nextApplicationNumber("whitelist");
    const created = await prisma.whitelistApplication.create({
      data: {
        ...data,
        applicationNumber,
        userId: user.id,
        discordId: user.discordId,
        discordUsername: user.username,
        status: "SUBMITTED",
        submittedAt: new Date(),
        score: graded.score,
        maxScore: graded.maxScore,
      },
    });
    applicationId = created.id;
    version = created.id ? 1 : 1;
  }

  const answerOperations = questions.map((q, index) => {
    const isCorrect = graded.results.find((r) => r.questionId === q.id)?.isCorrect ?? false;
    return prisma.whitelistAnswer.upsert({
      where: { id: `${applicationId}-${q.id}` },
      update: {
        answer: String(answers[q.id] ?? "").slice(0, 8000),
        order: index,
        isCorrect,
      },
      create: {
        id: `${applicationId}-${q.id}`,
        applicationId,
        questionId: q.id,
        questionText: q.question,
        answer: String(answers[q.id] ?? "").slice(0, 8000),
        order: index,
        isCorrect,
      },
    });
  });

  await prisma.$transaction([
    ...answerOperations,
    prisma.regulationAcceptance.upsert({
      where: { userId_regulationId: { userId: user.id, regulationId: regulation.id } },
      update: { acceptedAt: new Date(), version: regulation.version },
      create: {
        userId: user.id,
        regulationId: regulation.id,
        version: regulation.version,
      },
    }),
    prisma.user.update({
      where: { id: user.id },
      data: {
        steamHex: parsed.data.steamHex,
        steamId: parsed.data.steamId ?? null,
        phone: user.phone,
      },
    }),
  ]);

  const regulationAccepted = true;

  await createNotification({
    userId: user.id,
    type: "whitelist_submitted",
    title: "Whitelist inviata",
    body: `La richiesta ${applicationNumber} è stata inviata. Punteggio automatico: ${graded.score}/${graded.maxScore}. Lo staff la valuterà a breve.`,
    link: "/dashboard/whitelist",
  });

  await dispatchEvent({
    staff: {
      channel: "whitelist",
      event: "whitelist_submitted",
      reference: applicationNumber,
      embed: staffEmbed({
        title: "Nuova richiesta di whitelist",
        description: `**${data.icName ?? user.username} ${data.icSurname ?? ""}** ha inviato la whitelist.`,
        color: COLORS.brand,
        url: adminLink(`/admin/whitelist/${applicationId}`),
        fields: [
          { name: "Numero", value: `\`${applicationNumber}\``, inline: true },
          { name: "Discord", value: `\`${user.username}\``, inline: true },
          { name: "Punteggio", value: `${graded.score}/${graded.maxScore}`, inline: true },
          { name: "Regolamento", value: regulationAccepted ? `v${regulation.version} accettato` : "—", inline: true },
          { name: "Ore FiveM", value: String(data.fivemHours ?? 0), inline: true },
          { name: "Steam Hex", value: `\`${data.steamHex ?? "—"}\``, inline: true },
        ],
      }),
    },
  });

  await logAudit({
    actorId: user.id,
    action: "whitelist_submitted",
    entityType: "whitelist",
    entityId: applicationId,
    meta: { applicationNumber, score: graded.score, maxScore: graded.maxScore, version },
  });

  revalidatePath("/dashboard/whitelist");
  revalidatePath("/dashboard");
  revalidatePath("/admin/whitelist");
  return { ok: true as const };
}
