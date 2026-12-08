import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { config } from "@/lib/config";
import { getSessionUser, hasAnyPermission } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Accesso richiesto." }, { status: 401 });
  }
  if (user.isSuspended) {
    return NextResponse.json({ error: "Account sospeso." }, { status: 403 });
  }

  const upload = await prisma.upload.findUnique({ where: { id } });
  if (!upload) {
    return NextResponse.json({ error: "File non trovato." }, { status: 404 });
  }

  const canRead =
    upload.userId === user.id ||
    hasAnyPermission(user, ["applications.view", "whitelist.view", "backgrounds.view", "users.view"]);
  if (!canRead) {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  }

  const baseDir = resolve(process.cwd(), config.uploads.dir);
  const filePath = resolve(baseDir, upload.storageKey);
  if (!filePath.startsWith(baseDir)) {
    return NextResponse.json({ error: "Percorso non valido." }, { status: 400 });
  }

  try {
    const buffer = await readFile(filePath);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": upload.mime,
        "Content-Length": String(buffer.length),
        "Content-Disposition": `inline; filename="${upload.filename.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "File non disponibile." }, { status: 404 });
  }
}
