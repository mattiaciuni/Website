import { NextResponse } from "next/server";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import { getSessionUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { ALLOWED_UPLOAD_TYPES } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Accesso richiesto." }, { status: 401 });
  }
  if (user.isSuspended) {
    return NextResponse.json({ error: "Account sospeso." }, { status: 403 });
  }

  const limit = rateLimit(`upload:${user.id}`, 20, 5 * 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: `Troppi caricamenti. Riprova tra ${limit.retryAfter} secondi.` },
      { status: 429 }
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Richiesta non valida." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Nessun file ricevuto." }, { status: 400 });
  }

  const maxBytes = config.uploads.maxMb * 1024 * 1024;
  if (file.size === 0) {
    return NextResponse.json({ error: "Il file è vuoto." }, { status: 400 });
  }
  if (file.size > maxBytes) {
    return NextResponse.json(
      { error: `File troppo grande: massimo ${config.uploads.maxMb} MB.` },
      { status: 413 }
    );
  }

  const extension = ALLOWED_UPLOAD_TYPES[file.type];
  if (!extension) {
    return NextResponse.json(
      { error: "Formato non supportato. Carica PNG, JPG, WEBP o PDF." },
      { status: 415 }
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // Controllo firma file per evitare contenuti contraffatti.
  const signatureOk =
    (extension === "png" && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (extension === "jpg" && buffer[0] === 0xff && buffer[1] === 0xd8) ||
    (extension === "webp" &&
      buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP") ||
    (extension === "pdf" && buffer.subarray(0, 5).toString() === "%PDF-");

  if (!signatureOk) {
    return NextResponse.json({ error: "Il contenuto del file non corrisponde al formato." }, { status: 400 });
  }

  const safeName = file.name
    .normalize("NFKD")
    .replace(/[^\w.\- ]+/g, "_")
    .slice(0, 120);

  const storageKey = `${randomBytes(24).toString("hex")}.${extension}`;
  const dir = join(process.cwd(), config.uploads.dir);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, storageKey), buffer);

  const upload = await prisma.upload.create({
    data: {
      userId: user.id,
      filename: safeName || `allegato.${extension}`,
      mime: file.type,
      size: file.size,
      storageKey,
    },
  });

  return NextResponse.json({
    url: `/api/files/${upload.id}`,
    name: upload.filename,
    size: upload.size,
  });
}
