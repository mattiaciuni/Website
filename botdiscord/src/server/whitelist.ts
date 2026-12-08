import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";

type QueueActor = { displayName: string; email?: string; discordId?: string | null };

export type WhitelistDecision = "APPROVED" | "POSTPONED" | "REJECTED" | "IN_REVIEW" | "INTERVIEW";
export type VoiceStatus = "NOT_VERIFIED" | "PASSED" | "FAILED";

async function lockWhitelistMember(tx: Prisma.TransactionClient, memberId: string) {
  await tx.$queryRaw`SELECT "id" FROM "members" WHERE "id" = ${memberId} FOR UPDATE`;
}

function queue(tx: Prisma.TransactionClient, type: string, payload: Prisma.InputJsonObject, actor: QueueActor) {
  return tx.botCommand.create({ data: {
    type, payload: { ...payload, actorTag: actor.displayName }, createdBy: actor.email ?? actor.discordId ?? null,
  } });
}

function syncThread(tx: Prisma.TransactionClient, applicationId: string, actor: QueueActor) {
  return queue(tx, "WHITELIST_SYNC_THREAD", { applicationId }, actor);
}

export const WHITELIST_STATUS_LABELS: Record<string, string> = {
  NONE: "Non richiesta",
  PENDING: "In attesa",
  IN_REVIEW: "In valutazione",
  INTERVIEW: "Colloquio richiesto",
  POSTPONED: "Rimandata",
  APPROVED: "Approvata",
  REJECTED: "Negata",
};

export const VOICE_STATUS_LABELS: Record<string, string> = {
  NOT_VERIFIED: "Non verificata",
  PASSED: "Superata",
  FAILED: "Non superata",
};

export const REJECTION_REASONS = [
  "Età inferiore al requisito minimo (16 anni)",
  "Comportamento scorretto",
  "Mancanza di conoscenza del regolamento",
  "Flaming durante il colloquio",
  "Informazioni false",
  "Requisiti non soddisfatti",
  "Voce bianca non superata",
  "Altra motivazione",
];

export async function getWhitelistSettings(): Promise<{
  minAge: number;
  defaultPostponeHours: number;
  voiceRequired: boolean;
}> {
  const row = await db.whitelistSettings.findUnique({ where: { id: "main" } }).catch(() => null);
  return {
    minAge: row?.minAge ?? 16,
    defaultPostponeHours: row?.defaultPostponeHours ?? 24,
    voiceRequired: row?.voiceRequired ?? true,
  };
}

export function computeAge(birthDate: Date | null | undefined, declaredAge?: number | null): number | null {
  if (birthDate) {
    const now = new Date();
    let age = now.getFullYear() - birthDate.getFullYear();
    const month = now.getMonth() - birthDate.getMonth();
    if (month < 0 || (month === 0 && now.getDate() < birthDate.getDate())) age -= 1;
    return age;
  }
  return typeof declaredAge === "number" && Number.isFinite(declaredAge) ? declaredAge : null;
}

/** Crea la richiesta applicando subito la regola età minima lato backend. */
export async function createWhitelistApplication(input: {
  memberId: string;
  background: string;
  age?: number | null;
  answers?: Prisma.InputJsonObject;
  selfService?: boolean;
  actor: QueueActor;
}): Promise<{ applicationId: string; autoRejected: boolean }> {
  const settings = await getWhitelistSettings();
  return db.$transaction(async (tx) => {
  await lockWhitelistMember(tx, input.memberId);
  const member = await tx.member.findUnique({ where: { id: input.memberId } });
  if (!member) throw new Error("Cittadino non trovato.");
  if (input.selfService && (member.discordId !== input.actor.discordId || member.verificationStatus !== "VERIFIED")) {
    throw new Error("Completa la verifica Discord prima di inviare la candidatura.");
  }
  if (input.selfService && member.whitelistStatus === "APPROVED") throw new Error("La tua whitelist è già approvata.");

  const open = await tx.whitelistApplication.findFirst({
    where: { memberId: input.memberId, status: { in: ["PENDING", "IN_REVIEW", "INTERVIEW"] } },
    orderBy: { createdAt: "desc" },
  });
  if (open) throw new Error("Esiste già una richiesta whitelist aperta per questo cittadino.");

  const last = await tx.whitelistApplication.findFirst({
    where: { memberId: input.memberId },
    orderBy: { createdAt: "desc" },
  });
  if (last?.status === "POSTPONED" && last.retryAt && last.retryAt > new Date()) {
    throw new Error(`Il candidato potrà ripresentare la richiesta dal ${last.retryAt.toLocaleString("it-IT")}.`);
  }

  const age = input.age ?? computeAge(member.birthDate, member.declaredAge);
  if (age !== null && (!Number.isInteger(age) || age < 1 || age > 120)) throw new Error("Età non valida.");
  const underage = age !== null && age < settings.minAge;
  const reason = underage ? `Età inferiore al requisito minimo (${settings.minAge} anni)` : null;

  const application = await tx.whitelistApplication.create({
    data: {
      memberId: input.memberId,
      background: input.background,
      answers: input.answers,
      age,
      status: underage ? "REJECTED" : "PENDING",
      rejectionReason: reason,
      reviewedByTag: underage ? "Sistema · controllo età" : null,
      reviewedAt: underage ? new Date() : null,
    },
  });

  await tx.member.update({
    where: { id: input.memberId },
    data: { whitelistStatus: underage ? "REJECTED" : "PENDING" },
  });

  if (underage && member.discordId) {
    await queue(tx,
      "WHITELIST_NOTIFY",
      {
        discordId: member.discordId,
        outcome: "REJECTED",
        reason,
        applicationId: application.id,
      },
      input.actor,
    );
  }
  if (!underage && member.discordId && input.selfService) {
    await queue(tx, "WHITELIST_PENDING_ROLES", { discordId: member.discordId }, input.actor);
  }
  if (member.discordId) await syncThread(tx, application.id, input.actor);

  return { applicationId: application.id, autoRejected: underage };
  });
}

export type WhitelistDecisionInput = {
  applicationId: string;
  decision: WhitelistDecision;
  actorTag: string;
  actor: QueueActor;
  notes?: string | null;
  postponeReason?: string | null;
  postponeTopics?: string | null;
  postponeHours?: number | null;
  rejectionReason?: string | null;
  flaming?: boolean;
  fromDiscord?: boolean;
};

/** Decisione amministrativa con tutti i controlli obbligatori nel backend. */
export async function decideWhitelistApplication(input: WhitelistDecisionInput): Promise<{
  decision: WhitelistDecision;
  retryAt: Date | null;
  notificationQueued: boolean;
}> {
  const settings = await getWhitelistSettings();
  const reference = await db.whitelistApplication.findUnique({ where: { id: input.applicationId }, select: { memberId: true } });
  if (!reference) throw new Error("Richiesta whitelist non trovata.");
  return db.$transaction(async (tx) => {
  await lockWhitelistMember(tx, reference.memberId);
  const application = await tx.whitelistApplication.findUnique({
    where: { id: input.applicationId },
    include: { member: true },
  });
  if (!application) throw new Error("Richiesta whitelist non trovata.");
  const latest = await tx.whitelistApplication.findFirst({
    where: { memberId: application.memberId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true },
  });
  if (latest?.id !== application.id) throw new Error("Esiste una candidatura più recente per questo giocatore.");
  if (input.fromDiscord && (application.status === "APPROVED" || application.status === "REJECTED")) {
    throw new Error("Questa candidatura ha già un esito definitivo.");
  }

  if (input.decision === "APPROVED") {
    const age = application.age ?? computeAge(application.member.birthDate, application.member.declaredAge);
    if (age === null) {
      throw new Error("Approvazione bloccata: registra l'età del candidato prima di approvare.");
    }
    if (age < settings.minAge) {
      throw new Error(`Approvazione bloccata: il candidato ha ${age} anni, il minimo è ${settings.minAge}.`);
    }
    if (application.flaming || input.flaming) {
      throw new Error("Approvazione bloccata: il caso è marcato come flaming e richiede una nuova valutazione del responsabile.");
    }
    if (settings.voiceRequired && application.voiceStatus !== "PASSED") {
      throw new Error("Approvazione bloccata: la voce bianca obbligatoria non è stata superata.");
    }
    if (application.status === "POSTPONED" && application.retryAt && application.retryAt > new Date()) {
      throw new Error("Approvazione bloccata: il periodo di attesa del rimando non è ancora terminato.");
    }
  }

  if (input.decision === "POSTPONED" && !input.postponeReason?.trim()) {
    throw new Error("La motivazione del rimando è obbligatoria.");
  }
  if (input.decision === "REJECTED" && !input.rejectionReason?.trim()) {
    throw new Error("La motivazione della negazione è obbligatoria.");
  }

  const flaming = Boolean(input.flaming) || application.flaming;
  if (flaming && input.decision !== "REJECTED") {
    throw new Error("Un caso di flaming può essere chiuso solo con una negazione motivata.");
  }

  const requestedHours = input.postponeHours ?? settings.defaultPostponeHours;
  if (!Number.isInteger(requestedHours) || requestedHours < 1 || requestedHours > 24 * 30) throw new Error("Attesa non valida: inserisci da 1 a 720 ore.");
  const hours = requestedHours;
  const retryAt = input.decision === "POSTPONED" ? new Date(Date.now() + hours * 3_600_000) : null;
  const now = new Date();

  await tx.whitelistApplication.update({
    where: { id: application.id },
    data: {
      status: input.decision,
      reviewedAt: now,
      approvedAt: input.decision === "APPROVED" ? now : application.approvedAt,
      reviewedByTag: input.actorTag,
      reviewNotes: input.notes?.trim() || application.reviewNotes,
      flaming,
      postponeReason: input.decision === "POSTPONED" ? input.postponeReason?.trim() : null,
      postponeTopics: input.decision === "POSTPONED" ? input.postponeTopics?.trim() || null : null,
      postponeHours: input.decision === "POSTPONED" ? hours : null,
      retryAt,
      rejectionReason: input.decision === "REJECTED" ? input.rejectionReason?.trim() : null,
    },
  });

  await tx.member.update({
    where: { id: application.memberId },
    data: { whitelistStatus: input.decision },
  });

  let notificationQueued = false;
  if (application.member.discordId) {
    if (input.decision === "APPROVED") {
      await queue(tx, "WHITELIST_APPROVE", { memberId: application.memberId, applicationId: application.id }, input.actor);
      notificationQueued = true;
    } else if (input.decision === "POSTPONED" || input.decision === "REJECTED") {
      await queue(tx,
        "WHITELIST_NOTIFY",
        {
          discordId: application.member.discordId,
          outcome: input.decision,
          reason: (input.decision === "REJECTED" ? input.rejectionReason : input.postponeReason) ?? null,
          topics: input.postponeTopics ?? null,
          retryAt: retryAt?.toISOString() ?? null,
          applicationId: application.id,
        },
        input.actor,
      );
      notificationQueued = true;
    }
  }
  if (application.member.discordId) await syncThread(tx, application.id, input.actor);
  if (input.fromDiscord) await tx.logEntry.create({ data: {
    eventId: randomUUID(), type: "STAFF", module: "whitelist", action: `Decisione whitelist: ${input.decision}`,
    description: `Decisione registrata dal forum whitelist per ${application.id}.`, actorId: input.actor.discordId,
    actorTag: input.actorTag, targetId: application.member.discordId,
    meta: { applicationId: application.id, previousStatus: application.status, status: input.decision, origin: "discord" },
  } });

  return { decision: input.decision, retryAt, notificationQueued };
  });
}

/** Verifica vocale separata dalle altre valutazioni. */
export async function recordVoiceVerification(input: {
  applicationId: string;
  status: VoiceStatus;
  actorTag: string;
  actor: QueueActor;
  notes?: string | null;
  failReason?: string | null;
  fromDiscord?: boolean;
}): Promise<{ autoRejected: boolean }> {
  if (!["NOT_VERIFIED", "PASSED", "FAILED"].includes(input.status)) throw new Error("Esito voce bianca non valido.");
  const settings = await getWhitelistSettings();
  const reference = await db.whitelistApplication.findUnique({ where: { id: input.applicationId }, select: { memberId: true } });
  if (!reference) throw new Error("Richiesta whitelist non trovata.");
  return db.$transaction(async (tx) => {
  await lockWhitelistMember(tx, reference.memberId);
  const application = await tx.whitelistApplication.findUnique({
    where: { id: input.applicationId },
    include: { member: true },
  });
  if (!application) throw new Error("Richiesta whitelist non trovata.");
  if (input.fromDiscord && (application.status === "APPROVED" || application.status === "REJECTED")) {
    throw new Error("Questa candidatura ha già un esito definitivo.");
  }
  if (input.status === "FAILED" && !input.failReason?.trim()) {
    throw new Error("La motivazione dell'esito negativo della voce bianca è obbligatoria.");
  }

  const autoRejected = input.status === "FAILED" && settings.voiceRequired;
  const now = new Date();

  await tx.whitelistApplication.update({
    where: { id: application.id },
    data: {
      voiceStatus: input.status,
      voiceVerifiedAt: input.status === "NOT_VERIFIED" ? null : now,
      voiceStaffTag: input.actorTag,
      voiceNotes: input.notes?.trim() || null,
      voiceFailReason: input.status === "FAILED" ? input.failReason?.trim() : null,
      ...(autoRejected
        ? {
            status: "REJECTED",
            reviewedAt: now,
            reviewedByTag: input.actorTag,
            rejectionReason: "Voce bianca non superata",
          }
        : {}),
    },
  });

  if (autoRejected) {
    await tx.member.update({ where: { id: application.memberId }, data: { whitelistStatus: "REJECTED" } });
    if (application.member.discordId) {
      await queue(tx,
        "WHITELIST_NOTIFY",
        {
          discordId: application.member.discordId,
          outcome: "REJECTED",
          reason: "Voce bianca non superata",
          detail: input.failReason?.trim() || null,
          applicationId: application.id,
        },
        input.actor,
      );
    }
  }
  if (application.member.discordId) await syncThread(tx, application.id, input.actor);

  return { autoRejected };
  });
}

export async function saveWhitelistSettings(input: {
  minAge: number;
  defaultPostponeHours: number;
  voiceRequired: boolean;
}): Promise<void> {
  const minAge = Math.min(Math.max(Math.trunc(input.minAge), 13), 30);
  const defaultPostponeHours = Math.min(Math.max(Math.trunc(input.defaultPostponeHours), 1), 24 * 30);
  await db.whitelistSettings.upsert({
    where: { id: "main" },
    create: { id: "main", minAge, defaultPostponeHours, voiceRequired: input.voiceRequired },
    update: { minAge, defaultPostponeHours, voiceRequired: input.voiceRequired },
  });
}
